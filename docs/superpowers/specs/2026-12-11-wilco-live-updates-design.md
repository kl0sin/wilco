# wilco: live updates

Status: built (2026-12-11), branch feat/live-updates. Prototype: `.superpowers/prototypes/live-updates/index.html` in the main tree, not in git. It has a switch for the whole board and issue page under options A, B and C, a strip with one card per option reacting to the same press, light and dark, 1440 and 390.

## Why

The owner picked this as the next feature (2026-12-11). Today a board, a backlog, the issue list or an issue page shows another person's change only after a reload, a refused move of one's own, or a return to the tab (board-page.ts, "plan decision 27"; `docs/self-host/known-limits.md`: "There are no live updates"). Since assistants (MCP) and the CLI change issues from outside the browser, a person watching a board sees nothing happen while Claude Code moves the cards. A card should move by itself, a comment should appear in Activity and a new issue should appear in the list while the person watches.

## What exists already, and is reused

- **One journal of every change.** Every write to an issue goes through `apps/api/src/issues/` (`write-path.spec.ts` enforces it), and every change a person can see writes a row of `issue_event`: fields, status, rank (`rankRow`), sprint (planning's history rows), comments (`commented`, `comment_edited`, `comment_deleted`), links (on both ends, each in its own project), attachments, delete and restore, undo, import, the sprint settle. Each row has `project_id`, `issue_id`, the actor, `via` and `client_name`. Writes with no row should not change what a page shows: `rebalance` keeps the order, and the first parent cleared in `epics.ts` writes its own row. The build confirms the rest (the second `parent_id = null` in `epics.ts`, delete and restore) with the API e2e cases below. Sprints (`sprint`: create, rename, start, end, shift) are the one thing the backlog draws that has no journal row.
- **Quiet re-reads that keep what is on screen.** `BoardStore.reload` keeps the board until the answer and reads every page shown; `hold()` defers reloads while a drag or the move panel is open and reads once when let go. Moves still on their way are painted over the server's answer (`pending`). `IssueStore.refresh` reads the issue and its Activity again "so open editors keep what was typed", and `reloadActivity` merges the new first page into what is loaded. `BacklogStore.refresh`/`reread` exist. `IssueListStore` has `load` and `more` and no reload.
- **The return to the tab.** The board (`board-page.ts`) and the For you probe (`session/for-you-probe.ts`) re-read on `visibilitychange`.
- **Conflicts.** Saves send a version. A 409 `version_conflict` shows `app-conflict-banner` above the header, the draft stays, and the next Save is the person's choice. A refused board move (`MoveReason 'changed'`) flies the card back and says why. A deleted issue has its own page state (`IssueStore.deletion`) with Restore for those who may. Description drafts survive a reload.
- **Who did it.** `VIA` (`issues/via.ts`) and Activity's "over MCP · Claude Code". The CLI is recorded as a client of `/mcp` ("Tom R., over MCP (wilco-cli)", CLI design decision 11). A board card's foot line names the last change (`lastChange`: kind, field, new value, actor, time) but not its channel.
- **Changed since my last visit.** Board cards carry `changed`, measured against the visit (`BoardVisits`).
- **Access.** `visibleProjectIds(db, access)` is the SQL twin of the read rule. `liveBindings` reads a person's bindings, with a project's own Ideas read through its parent's bindings.

## Owner's choices (2026-12-11)

All three recommendations taken: B (a tag with the actor's face and name for 4 s) marks someone else's change; the early note under a field being edited; For you live only in the sidebar mark.

## Decisions

1. **Transport: Server-Sent Events.** `GET /api/v1/live` answers `text/event-stream`, and the web opens it with `EventSource` on its own origin with the session cookie. It needs no library on either side and is plain HTTP, which Caddy flushes at once (its docs: a `text/event-stream` response is flushed immediately, whatever `flush_interval` says). Rejected:
   - WebSocket: the talk is one way, and it adds an upgrade path through every proxy, an origin check written by hand and a library in Nest.
   - Polling: the load grows with every open tab whether anything changed or not, and the delay is the interval. The return-to-tab re-read stays as the fallback.
2. **Fan-out: PostgreSQL `LISTEN`/`NOTIFY` from triggers, through the same path with one API process or many.** Migration `0035_live` adds three triggers:
   - A statement-level `after insert` trigger on `issue_event` (`referencing new table`). Per project touched it sends one `pg_notify('wilco_live', …)` with the project's id and key and the keys of up to 40 issues. With more than 40 it sends the project with `all: true`, which covers an import batch and a multi-row plan, and stays well under NOTIFY's 8,000-byte payload limit.
   - The same trigger on `sprint` (insert, update), sending the project with `all: true`.
   - On `role_binding` (any change), `project` (update of `visibility`, `archived_at`) and the user's deactivation, a trigger sends `pg_notify('wilco_access', '')`.
   A NOTIFY is delivered only when its transaction commits: a rolled-back write says nothing, and a re-read after the nudge always sees the write. One trigger covers every write path (REST, MCP, the CLI, import, undo, the settle) with no change to the ~20 write sites. Rejected:
   - An event emitter called from the services: twenty call sites, it fires before the commit (or on a rollback), and it misses other replicas.
   - Redis: one more container on a single-box install.
3. **Each API process holds one `LISTEN` connection of its own**, a plain `pg.Client` outside the pool with no statement timeout. If it drops, it is opened again with backoff (1 s, doubling, at most 30 s), and once it listens again every open stream gets `reread`, because nudges sent in the gap are lost. `DATABASE_URL` must reach PostgreSQL directly or through a session-mode pooler: a transaction-mode pooler (PgBouncer `pool_mode=transaction`) breaks `LISTEN`. The self-host docs say so.
4. **The payload names; it does not carry.** The client gets `{ "project": "DSP", "keys": ["DSP-16"] }` or `{ "project": "DSP", "all": true }` and re-reads through the endpoints it already uses. The read path stays the one place that applies access, redaction (a link to an issue the reader cannot see is never named), the viewer's own marks (`changed`, For you) and the order. A link event names, in each project's nudge, only that project's own issue. Rejected: the full row in the payload, which would duplicate every read rule per viewer, go stale against the board's order, and break the 8 kB limit.
5. **Access: a nudge goes only to people who may read the project.** On connect the stream computes the set of project ids the person may read, with `liveBindings` and `visibleProjectIds`, as every read does. It computes the set again for every open stream when `wilco_access` arrives (one query per open stream; there are tens of them, not thousands). A nudge for any other project is never written to that stream. The route is session-only, like all of `/api/v1`: a bearer token gets 401, because assistants and the CLI do not listen. On sign-out the tab closes its stream. A session ended elsewhere is caught when the stream reconnects, at the latest after its 10-minute life (decision 6). Until then it hears only keys from projects it could read, and every re-read is authorised again.
6. **A stream's life.** The first event is `ready`, and the page re-reads once to catch up on the gap since its last read. A comment line (`:`) goes out every 25 s: nginx's default `proxy_read_timeout` is 60 s and Cloudflare answers 524 after 125 s with no bytes. Headers are `Cache-Control: no-store, no-transform` and `X-Accel-Buffering: no` (nginx), and the app compresses nothing. The server ends a stream after 10 minutes, plus or minus one minute so streams do not all end together, and `EventSource` reconnects. That re-checks the session and starts with `ready` again: one extra read per tab every 10 minutes. `retry:` is sent as a random 3 to 8 s, so after a restart the clients do not all come back at once. At most 20 streams per person per process: the 21st ends the oldest. On shutdown (`onApplicationShutdown`) every stream is ended first, or `server.close` would wait on them forever. This covers `compose up --wait` and the e2e teardown.
7. **Missed events are caught up by re-reading, never replayed.** There is no `Last-Event-ID` and no stored queue. A page re-reads whatever is on screen after `ready`, after `reread`, and after a return to the tab (as today).
8. **Tabs, background and phones: one rule.** A tab holds a stream only while it is visible and someone is signed in. It closes the stream 30 s after the tab is hidden (a quick switch away and back keeps it), and opens it again on return. The reopened stream's `ready` is then the return-to-tab re-read for every page that watches: the backlog, the list and the issue page gain it, and the board's own `visibilitychange` re-read goes, or the board would read twice. The For you probe keeps its own. This keeps background tabs from holding sockets, keeps a phone's suspended page from mattering, and keeps plain HTTP/1.1 (`http://localhost:3000`, `http://wilco.lan`) under the browser's six connections per origin unless six windows are visible at once. Behind Caddy with TLS, everything is HTTP/2. Rejected for now: one stream shared by all tabs (a leader through Web Locks and `BroadcastChannel`). It is the step to take if the six-connection limit is ever seen.
9. **The web: one small service, and quiet reads in each store.** `live/live-updates.ts` (root-provided, loaded with the shell's deferred chunk like the For you probe, nothing of it in the initial bundle) owns the `EventSource`. A page registers what it shows (`watch({ project, keys? }, read)`) and is called when a nudge matches. Calls are gathered per page: a read starts 400 ms after the last nudge, at most one every 2 s, and a nudge during a read owes one more read after it. Each store gains a **live read**:
   - **It is quiet.** It does not set `refreshing` (no "Updating…"), does not bump the summary's revision (the Showing line is not said again), and shows no error when it fails (the next nudge or the return reads again).
   - **It waits.** It respects `hold()` (a drag, the move panel), waits for the store's own writes to drain (`IssueStore.drain`), and skips while a Show more is on its way, owing one read after it.
   - **Per store:** `BoardStore.reload` gains a quiet flag. `BacklogStore` uses `reread` quietly and reads the sprints too. `IssueListStore` gains `reload` (every page on screen, as the board's). `IssueStore.refresh` becomes reachable as a live read and also reads the links.
10. **The contract gains the channel on a card's last change.** `lastChangeSchema` gets `via` and `clientName` (nullable), filled from the same `issue_event` row, so the card can say "Maja W. · Claude Code". Activity already has both. The nudge carries no actor: who did it is read with the change.
11. **Own changes.** A nudge for the person's own write still re-reads, because their other tab must follow. A change whose actor is the person shows no "who" mark and no ring. In the tab that made it nothing moves, because the store already painted it.

## What is live, per screen

- **Board** (and the Ideas board, whose ideas are issues of an Ideas project, so it costs nothing more): yes. A nudge for the project re-reads the board. The keys are not used to read less in the first delivery (see "Load").
- **Backlog, sprints included:** yes, the lists and the sprints (the `sprint` trigger covers create, rename, start, end). Epic groups re-read only those that are open.
- **Issue list and saved views:** yes, re-reading every page on screen with the view's query.
- **Issue page and the preview (`?peek`):** yes, when the nudge names its key. The issue, Activity and the links are read. The epic's "Issues in this epic" reads again when the nudge names the epic or any key it lists.
- **For you:** only the sidebar's mark. On a nudge the probe asks `/me/for-you/new`, at most once every 15 s (once a minute stays the rule for navigations). The page itself is not live: "the list is never read again while the page is shown" is settled (For you design), and rows that jump under the reader's eye are what that rule prevents.
- **Not live** (the return to the tab still re-reads where it does today):
  - Releases: written by GitHub webhooks into `code_*` tables that have no journal. A trigger on `code_release` is the later step.
  - Projects, People, Members: rarely changed while someone looks at them.
  - Settings: two admins are covered by the version check and the conflict banner.
  - Deleted issues: an admin's page, short-lived.
  - The command menu and search results: they are read per keystroke anyway.
  - Connect, the guide, the sprint report: nobody else changes them.

## How a change looks

Settled for every option:

- Only `transform` and `opacity` move, on the existing tokens, and nothing moves under reduced motion: the final state is drawn at once.
- No toast for someone else's change, no count, no orange (a change that has happened is not "about to happen").
- No box inside a box, no tinted card. The landed ring (`wl-landed`, `--accent`, orange) is not reused for this.
- **A card or row that moves** slides from where it stood to its new place by a FLIP written by hand (`Element.animate` on `transform`, `--dur-slow`, `--curve-move`), as the board's drag does. It is not `withReorderMotion`: a view transition may take the page's pointer input while it runs (to confirm in the build), and someone else's change must never eat the person's click.
- **A new card or row** fades in where it lands (`wl-fade-in`, opacity). One that leaves fades out (`wl-fade-out`) before the others close up.
- Nothing is inserted or moved under a pressed pointer (`hold()`). Focus stays on the card or row that held it, wherever it goes. If that card leaves the screen, focus goes where the refused-move code sends it today.
- A row arriving above the reading position does not push the page: the browser's scroll anchoring (`overflow-anchor`, on by default) keeps it.
- **A field on the issue page** that changed cross-fades its value (opacity, `--dur-base`). The title and the description change in place when nobody is editing them.
- **A comment or change arriving in Activity** enters at the top with the fade of a sent comment (`li.wl-new`). Its row already says who: "Maja W. commented over MCP · Claude Code".
- **Board cards** also keep the "changed since my last visit" mark, which the re-read lights for cards changed by others. That is the lasting trace; the motion is only the moment.
- **Screen readers.** Board and list changes are not announced (a busy board would talk without end). On the issue page, a comment from someone else is said politely ("Maja W. commented."), at most once every 10 s. The edit note below is a polite status.

**Open for the owner: what marks someone else's change on a card or a field** (the prototype shows all three):

- **A, quiet.** The slide, and the card's foot line takes the new words ("Piotr moved it to In progress · now"). Nothing else.
- **B, who did it (recommended).** The slide, the new foot line, and a tag on the card's top edge: the actor's face and name, filled in ink ("Piotr", "Maja W. · Claude Code"). It stands for 4 s, then fades (opacity, `--dur-base`). Under reduced motion it appears and goes without fading. On the issue page the same tag stands beside the changed field's value. It answers the question the feature exists for (was that a person or an assistant?) where the eye already is, without a toast. It is the bold option of the three, as the owner asked for one (2026-12-10).
- **C, neutral ring.** The slide, the foot line, and a 1.5 px ink ring that fades over `--dur-ring` (700 ms), drawn by a pseudo-element whose opacity is animated. It is the landed ring's shape in a neutral colour. It says "here", but not who.

## Conflicts

- **The title or description I am editing changes.** My text stays exactly as typed. Under the field, where I am typing, a polite status line in `--text2`:
  - "Piotr changed the title while you were writing. Save puts yours in its place; Cancel shows theirs."
  - For an assistant, in the `VIA` form: "Maja W. changed the description over MCP · Claude Code while you were writing. …"
  Today a save sends the version of the store's last read (`confirmed`), so a live read would quietly move it forward, and Save would overwrite with no note and no 409. So an open title or description editor pins the version it opened on, passed as `basedOn` (which exists for a draft kept across a reload). Once the note has shown, the pinned version moves to the one the note came with, so a Save made knowingly is not refused. A later change still answers 409 with today's conflict banner. A Save made before any nudge arrived keeps today's 409 path. There is no merging of texts.
- **I drag a card that someone else moves meanwhile.** Reloads are held while the drag runs (as today), and nothing is pulled from under my hand. On the drop, the server's refusal (`changed`) flies the card back with today's sentence, and the held read then shows where they put it. A drop into the column they chose is refused too: `sameMoveAgain` forgives only the caller's own repeat. The card then shows where it already is, which is where I wanted it.
- **The issue I am reading is deleted.** The live read shows today's deleted state ("Deleted by Piotr", just now, Restore for those who may). An open description draft stays in the browser as it does across a reload.
- **The issue is moved to a project I cannot see, or its project becomes private.** The read answers 404 and the page shows its not-found state, as a reload would. It never shows where the issue went.
- **Undo stays mine.** No Undo is ever offered for someone else's change. My own standing Undo is withdrawn when a live read shows a later change to that card (`undoStands`, which exists), and the server refuses an undo over another person's later move anyway.

## Load and limits

- **Writes.** One `pg_notify` per statement per project touched. It is not measurable beside the write itself.
- **The server per nudge.** One loop over the process's open streams, checking a set of project ids in memory. There is no database query per nudge.
- **Re-reads.** Each open page of the project reads at most once every 2 s. With V people watching one board and changes arriving faster than one every 2 s, that is at most V/2 board reads a second, for example 15 a second for 30 people during an assistant's burst. Before landing, the delivery measures one board read on the 10,000-issue fixture and records it in this design. If it is too slow, the next step is to read only the named cards (`GET /board?keys=`). That step is not built first. Measured 2026-12-11 on a scratch database with 10,000 open issues and 200,000 history rows in one project (`GET /board?scope=open`, 200 cards, through the API in the e2e harness, 20 warm reads with the machine's load near 15 from a browser run beside it): median 23 ms, 95th percentile 30 ms, the first (cold) read 44 ms. At 15 reads a second that is about a third of one core, so the keyed read stays unbuilt.
- **Connections.** One socket per visible tab, plus one database connection per API process.

## Testing

- **Unit (web).**
  - `live-updates.spec.ts`, on fake timers and a fake `EventSource`: it opens only when signed in and visible, closes 30 s after hiding and opens again on return. `ready` and `reread` call every watcher. Nudges are gathered (400 ms, at most one every 2 s, one owed during a read) and sent by project and key.
  - Each store's live read: it never sets `refreshing` or the summary's revision, waits under `hold()`, waits for writes to drain, and leaves Show more alone.
  - The FLIP helper does nothing under reduced motion. The who-tag of option B stands for 4 s.
  - The edit note's sentences. The version a Save sends: the pinned one before the note, the note's after it, and never one a live read brought in unseen.
- **Unit (API).** The stream's filter by project set, the heartbeat, its life and `retry`, the 20-stream cap, and the end of every stream on shutdown.
- **API e2e** (`test/live.e2e-spec.ts`, a database of its own). Each case opens a stream with a session cookie and reads its chunks:
  - A move over REST, an MCP `update_issue`, a comment, a link across two projects (each side hears only its own key), an undo, a delete and a restore each arrive.
  - A rolled-back write sends nothing. A 41-issue plan and an import batch send `all`.
  - A Member without a binding hears nothing of a private project. A binding removed while the stream is open stops the nudges.
  - A bearer token gets 401.
  - After `pg_terminate_backend` on the listening connection, the streams get `reread` once it listens again.
  - `app.close()` ends the streams.
- **Flows** (`e2e/flows/live.spec.ts`, two browser contexts: Anna and Piotr, each signed in on their own; at 1440 and at 390 with touch):
  - Piotr moves a card, and Anna's board shows it in the new column within 5 s without a reload, with option B's tag.
  - A comment made through `/mcp` with Piotr's token appears in Anna's Activity.
  - Anna creates an issue, and it appears in Piotr's list and his backlog.
  - Anna edits the title while Piotr changes it, and the note shows; Save keeps Anna's.
  - Piotr deletes the issue Anna has open, and her page shows the deleted state.
  - A context with `reducedMotion: 'reduce'` sees `document.getAnimations()` empty after a remote move.
  - axe passes in light and dark.
- **Styleguide.** The who-tag (person, assistant, long name at 390) and the edit note, in light and dark.

## Docs that become false when this lands

- `docs/self-host/known-limits.md` line 39 ("There are no live updates").
- The comments design: line 21 ("Live updates while the page is open" in Not done) and line 88 ("there are no live updates").
- The code-and-releases design's "no realtime" note.
- The comment above the board's `visibilitychange` re-read (`board-page.ts`, "plan decision 27").
- `docs/self-host/proxy-and-internet.md` gains a short "Live updates" part: nginx needs nothing more than `X-Accel-Buffering` (sent by wilco), Cloudflare needs nothing, and a transaction-mode pooler breaks it.

## As built (2026-12-11)

Where the build departs from the text above, or the text was silent:

- The streams end in `onModuleDestroy`, not `onApplicationShutdown`: Nest closes the HTTP server between the two, and would wait on open streams.
- The access trigger also fires on a new project, since a project the whole organisation reads needs no binding. A stream whose projects cannot be worked out again (the database unreachable) ends, and its reconnect checks the session. A nudge waits for an access check before it in the same stream.
- The Jira import writes one issue per transaction, so it sends one key per issue, not `all`.
- The who-tag is shown only after a nudge, never after `ready` or `reread`, or a return to the tab would tag everything changed meanwhile. It names `lastChange` on a card, so a comment, which is not a card's last change, tags no card. Rows of the backlog and the list carry no last change and get the slide and the fade only. On the issue page the tag stands at the end of the changed Details row, read from the new Activity entries.
- The title saves on Enter and closes on Escape, so its note says "Enter puts yours in its place; Escape shows theirs."; the description's says Save and Cancel, as written above. The note is shown on a catch-up too: a conflict is not a mark.
- An epic's page listens to its whole project (its issues may change without naming the epic) and reads "Issues in this epic" on each read.
- A live read waits while a row or card is lifted (`wl-dragging`), as the board's `hold()` does for its drag and move panel.
- The review (2026-12-11) changed four things. The 400 ms gather never puts a read past 2 s after the first nudge it owes, so a burst from an assistant still reads every 2 s. For you owes one ask for a nudge inside its 15 s. The Labels field pins its labels and version as the title does, so a Save over labels changed meanwhile meets today's 409 banner. On the Status row the who-tag stands beside the value, as option B shows it.
- While the title note shows, a later change to the title moves the pin and the note again; it does not answer 409.
- The minors of the review, fixed 2026-12-11, with the owner's look decisions of that day:
  - Under 640, with Details folded, the who-tag of the newest change someone else made to the issue (any field, the title and the description included; a comment is not a change) also stands beside the status in the issue's header. A pane or a modal keeps Details open and shows no header tag.
  - On the rail's select rows (Assignee, Type, Priority, Size, Sprint, Parent, Labels) the value goes snug to its words while a tag stands, and the tag stands after it in the row's free room, so the value is never covered.
  - Where there is room the tag says "Maja W. · Claude Code". In a narrow place (measured once as it fades in: the name would be cut beside the assistant) it keeps the person's name whole and drops " · Claude Code", which Activity names; a name too long for the place alone is cut last. This replaces the review's "cut the name first".
  - Custom fields edited in place (a date, a number, a text, the multi-select's menu) and the selects on an Ideas row pin the value and version they opened on, as Labels do: a save over a value changed meanwhile sends that version and meets the conflict.
  - When the last stream sent no `ready` (a proxy refused it, or answered and held its events back), a return to the tab reads every live page again, as the board did before. A refused stream asks `/me`; a 401 takes the tab to sign in and back, as any request's 401 does, and stops the retries; any other answer leaves the session as it is.
  - The LISTEN connection has TCP keepalive after 30 s idle. A stream reads its projects afresh after counting the access changes, works them out again in `open` when one came in between, and a client that left meanwhile opens no stream.
  - A live read held by a drag or the move panel stays quiet when let go; the backlog's and the list's live paint waits until no row is lifted; a page of Show more pressed during a list's live read is kept; an Ideas live read that began before one's own reorder or save in place is dropped (the write's own nudge reads again); an issue's live answer older than the confirmed version is dropped.
- After the first full CI (night 2026-12-11 to 12): a live read that began before the person's own action never paints over it. The backlog reads on by the pages Show more brought (not by the rows a move added), keeps a group the person opened while the read skipped it as folded, and keeps the epic order shown while an epic move is on its way; the link picker keeps its active option when a live read brings the same options; the Ideas page watches only its project's key and counts its own pane saves as writes; a late "Taken back." is not said over a newer toast (default taken: the newer toast keeps its Undo); a live slide gives focus back only when the paint lost it to the body (default taken: focus the person moved elsewhere, such as to a toast, stays there); a refusal's reload overtaken by a live read answers with that read, but a quiet live read overtaken by a scope or filter change answers nothing, so no card is tagged for the new query. The Ideas screens now make every live read they owe, a few more than before.
- The review of those fixes (2026-12-12):
  - The rule "a read that began before the person's own change never paints over it" is one helper, `live/own-changes.ts` (`OwnChanges`): a change is held while its write is on its way and from its save until a read that began after the save answers; a refused one is dropped. The board's saved moves, the backlog's epic moves and the Ideas reorder use it. The link picker's kept highlight is not this rule (it keeps a highlight across the same options, with no read that begins) and stays its own.
  - The backlog puts only the person's own epic moves on top of a read's order (those on their way and those saved since it began), so another person's epic reorder shows and a refused move leaves its place. A fold opened while a read that began with it closed is on its way reads its group again. End sprint and a switch of view forget the pages Show more brought; a live read waits for the pages on their way, and a page pressed during one is read after it.
  - An Ideas live answer is no longer dropped for a save: each idea shown at a newer version than the answer's is kept as shown (a save in place or in the pane, or the pane's read after a refused save), and the rest is painted. Only a reorder, which has no version, still drops the answer.
  - A board refusal whose reload a failing live read overtook shows its own read. A late "Taken back." compares the toast itself, not its words. The link picker's highlight goes back to the first option on typing, where a held Enter acts.
  - A nudge that lands while a page's first load (or the list's filter change) runs is read once it answers, on the board, the backlog, the list, the issue page and the Ideas page, which now watches from the start. A catch-up still marks nothing; the board compares cards for who-tags as they stood just before the paint.
  - The owner's open choice on a comment within the catch-up after a page opens, default taken: "a nudge right after a catch-up marks nothing" stays, and the live flow comments once the issue page has gone quiet (the stream answered and no read of the page for 2.5 s): a freshly opened page gets no catch-up, since the shell opens the stream before the page watches.
- The board below 600 px (one column at a time), the owner's choice 2026-12-12 (next-020 set 3, option A): a card someone else moves out of the column on screen stays in its place for 2.4 s with their who-tag and its new last change ("Piotr moved this to Code review, just now"), then slides out to the right and fades (`--dur-slow`, `--curve-in`, 60 % of its width; the board clips it on the x axis, so nothing scrolls sideways), and the cards below close up by the live slide. Under reduced motion nothing moves: the card is gone after the same pause. Cards that leave in one read leave together. Only a status change by someone else does this: the person's own moves, a catch-up, a card that left the board (a filter, its sprint, deleted) and the Done panel's rows leave as before, and so does every card at 600 px and wider. The pause never holds the person up: a press anywhere on the board waits until it is let go (so nothing moves under the finger), the card's link still opens the issue, and Move to or Alt and an arrow on it make it leave at once and do nothing else (its moves belong to the column it has left). Focus on it goes to the card that takes its place, else the one before it, else the column's heading. Nothing new is announced. Choosing another column, widening the window or another project drops the pause, and a card a later read puts back in the column (an Undo) stays there as any card. The build found that the production CSS writes the duration tokens in seconds (`.28s`), so the live slide read 0.28 ms and showed no motion: `tokenMs` in `live/flip.ts` now reads both, and the live slide moves for its 280 ms as designed.

## Presence (2026-12-12)

The owner chose option C of set 2 in `.superpowers/prototypes/next-020/index.html` (2026-12-12): a quiet line under the title. Tried locally the same day, it pushed the status row and the body down 30 px whenever someone came or went, and on every open of an issue someone already had open (the roster lands after the first paint): "ekran skacze po prostu". He then chose option B of `.superpowers/prototypes/presence-steady/index.html` ("rekomendacja jest faktycznie zasadna"): the faces and short words, "Maja W. is here", at the key line's end, before "⋯". That line is always drawn and keeps its 20 px, so nothing on the page moves: the line fades in (`wl-fade-in`) and out (`wl-fade-out`), opacity only. The words stand whole where the line has room and not at all where it has none (they give way before the epic's tag is cut); the faces always stand. With two or three people the words name them all; from four on they name the first two to arrive and "and others". At most three faces overlap as the face stack draws them, with no "+N" and no count anywhere. The faces are a button that lists everyone ("Looking at this issue now"); Escape or a press elsewhere closes the list and focus returns to the button; the list opens under the faces, ending at their end, and is pushed onto the screen at 390. A face fades in (opacity, `--dur-base`) only when its person arrives; nothing moves under reduced motion. Arrivals are not announced to screen readers (as on the board); the button's name lists everyone.

Decisions (the owner's autonomy rule: the brief's defaults, taken):

1. **Per open, visible tab, through its stream.** `ready` now carries the stream's random id (`{ "stream": "…" }`). A page showing an issue says so with `PUT /api/v1/live/presence/:key?stream=…` and stops with `DELETE` on the same address; the tab says it again for every key it shows after each `ready` and `reread` (a new stream after the 10-minute life, a reconnect, a return to the tab). Presence ends when the page leaves the issue, or when its stream ends: the tab hidden 30 s, closed, signed out, the person disabled, or the project no longer readable (the stream's access recheck drops it). Only session streams exist, so assistants, tokens and the CLI never appear; `/api/v1` refuses them with 401 as before.
2. **Access.** PUT and the read go through the issue read (`IssueService.get`): a key the caller cannot read is the usual 404 and is never announced. The `presence` event goes only to streams that may read the issue's project, and a person whose access to the project goes is dropped from it. A person never sees themselves, and the same person in two tabs (or a page and a pane) is one face, at their earliest arrival.
3. **Nothing stored.** The roster is in memory, in every API process, built only from NOTIFYs on the hub's LISTEN connection (a third channel, `wilco_presence`): `{ on, stream, user, key, project, since }` (`project` is the project's id; an "off" names none, the entry it ends does). The process that holds the stream adopts a PUT it hears for that stream and that person (any process may answer the PUT), and sends the entry again on every 25 s beat with its first arrival time, so a process that starts later learns the roster and "the first two to arrive" stays the same. Every process drops entries not heard for 60 s, swept on its own 25 s interval while its roster holds anything (a process with no streams sweeps too), so at most about 85 s (a process gone, a lost "off", a PUT racing a close, a stream id that is no stream). A stream ended by its 10-minute life says no "off": the browser is back on a new stream within seconds, and its PUT keeps the person's first arrival (the earliest of their entries for the issue), so nobody sees them leave and arrive again. Every process caps the roster the same way, as it hears the NOTIFYs: at most 4 issues per person's stream (a page, a pane, a modal and a spare) and a person's entries on at most 20 streams; a new entry past a cap drops the least lately heard (a whole stream's entries for the 20th), and the others are told. A PUT naming a stream id that is no live stream of the caller's is not refused: only the process holding a stream knows it, and any process may answer the PUT, so the caps bound it instead (it counts against the caller's own caps, never someone else's, and goes stale in a minute). DELETE answers 404 to a key that cannot exist. No table, no history, nothing in the audit log.
4. **Names only, then a read.** A change of the roster sends the browser `event: presence` with `{ "key": "DSP-16" }`; the page then reads `GET /api/v1/live/presence/:key` (`{ people: PersonRef[] }`, by first arrival, without the reader). It is not a `nudge`: the issue is not read again and no who-tag stands.
5. **Where.** The issue page and the issue preview (pane and modal) draw the same header, so both show the line and both count as looking. An idea's page shows it too, at its key line's end. Nothing in lists, the board, the sidebar or For you.
6. **Focus.** When the last person leaves while the button or its list has focus, focus goes to the issue's title (the page's heading) without scrolling, as when a control the page drew goes. Focus anywhere else stays where it is: a reader scrolled down with focus on the page is not moved to the title. An idea's page says "idea" in the button's name and the list (the words are the same).

## Not done

Presence on a board or a list (who else is looking at this board), live cursors, typing indicators, merging two people's text, a per-person "what changed while you were away" digest, replaying missed events, live Releases, live For you rows, and live updates for assistants or the CLI (they read when they act).

## Size

From the measured pace of the last deliveries:

- API (migration, the listener, the route, e2e): about 3 to 4 hours.
- Web (the service, four stores' live reads, the motion, the note, the contract field): about 5 to 6 hours.
- Flows and the styleguide: about 2 hours.

One delivery, one review, one fix.
