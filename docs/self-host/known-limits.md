# Known limits

<!-- also: limitations, limits, not supported, missing features, roadmap, caveats -->

What wilco does not do yet, and where it stops. Each limit says what to do instead where there is something.


## Access and tokens

- People sign in with a link by email, or with Google: an address or a Google Workspace account from a domain in `ALLOWED_EMAIL_DOMAINS`, or one an Owner or Admin invited (or the development sign-in). Somebody who first came by a link cannot switch to Google. Passwords and other sign-in providers are not supported. See [Set up sign-in](sign-in.md).
- Web sessions have no rate limit, so a Viewer's deliberate script can append refused-command entries to the audit log without bound. A per-person limit is the fix when it is needed.
- Removing a person's project role ends that access at once and revokes only their tokens limited to that project; their sessions live on.
- Lowering an organisation Owner or Admin to Member revokes no token: their tokens limited to a private project they lost read nothing, and read again if they are raised back.
- Making a project private revokes no token: the tokens limited to it of people who lose access read nothing from then on, and read again if it goes back to the organisation.
- A token's name and last use are visible to its owner only.
- The Claude Code line with a token stores it in `~/.claude.json`, and pasted into a terminal it is kept in the shell history. The Claude Code plugin keeps it in the system keychain instead.
- A token that may change issues lets an assistant act on text other people wrote, which can carry instructions meant for the assistant. The server tells assistants to treat issue text as data.
- `assignee=me` in a shared filter link means whoever opens it.
- A picture from another host in a description or comment shows as a link to it, with its alt text, unless `WILCO_REMOTE_IMAGES=true`. With that setting, every reader's browser loads it from its host (the Content-Security-Policy then allows `img-src https:`), so whoever wrote it can see the readers' IP addresses and when they read it. wilco does not proxy remote pictures. People's Google pictures always load from Google.

## Sessions and unsaved work

- A session ends after seven days without use, and 30 days after its sign-in however often it is used (see [Sign-in](sign-in.md#sessions)).
- A description or a comment being written is kept in the browser tab until it is saved or cancelled, with the version it was written against, so a change somebody else saved meanwhile meets the conflict banner instead of being overwritten, unless the open editor showed who changed it while you wrote: then Save puts yours in its place. Other unsaved input (a title or labels being edited, a move's note, the new-project form) is lost when a session ends.

## Projects, fields and deleted issues

- The people screen loads everyone at once and finds by name in the browser, which stays quick to about 2,000 people.
- The **New issue** dialog has no custom fields: set them on the issue page once it is made. `POST /api/v1/projects/<key>/issues` and an assistant's `create_issue` set them as it is made.
- An assistant deletes an issue with `delete_issue` (a project Admin's token only), but cannot restore one: that stays in Settings › Deleted issues.
- A required field is enforced when a save clears it, not when an issue is created, so existing issues are never blocked.
- A removed (retired) status or issue type cannot be restored; its name can be used again. Retired custom fields and options can be restored.
- A deleted issue whose status or issue type was retired after the delete cannot be restored (409 `restore_retired`). Deleted issues cannot be searched or filtered in Settings › Deleted issues, and a deleted issue's page shows no links or activity until it is restored.

## Sprints, boards and time

- A sprint ends when somebody next reads or plans in its project after its last day (the backlog, the board, the issue list's sprint filter, `get_project_schema`, `search_issues` with a sprint, `get_board`), not at midnight: there is no job runner. The history and the audit log record it at that moment, written by wilco.
- Changing the organisation's time zone moves "today" at once, and nothing else: sprint days stay the dates they were, a sprint whose last day has now passed ends on the next read, and one that already ended stays ended when the zone moves back. A board or backlog already open in another tab keeps the old "today" until it is opened again.
- Live updates reach a tab only while it is visible: a tab hidden for 30 seconds closes its stream and reads again when you come back. Releases, the For you page itself (only its mark in the sidebar), Projects, People, Members, Settings and Deleted issues are not live; they read again on a return to the tab as before. Assistants and the CLI do not listen: they read when they act.
- Presence ("Maja W. is here", at the end of the issue's key line) shows only people with the issue or the idea open in a visible tab, on its page or in a preview, and only on that issue, never on boards or lists. It goes within a few seconds of their leaving, 30 seconds after their tab is hidden, or within about a minute and a half if a server process stops; nothing about it is stored.
- "Since your last visit" lasts until the app is loaded again. A visit is stamped only once the whole board has been shown without filters, so a visit that never showed every card marks more next time, never less. A change saved in the moment between the board's read and its stamp can be left unmarked.
- The board reads 200 cards a page with one "Show more" for the whole board, the Done column shows at most 30 issues (then links to the issue list filtered to the done statuses), and "Changed since my last visit" filters the cards already loaded.
- The "stuck" chip is worked out on every board read from the project's last eight weeks of moves, without a cache; with 200,000 history rows in one project it was measured at about 55 ms.
- A card whose status was removed after the board was loaded is not shown until the board is read again.
- Escape cancels a drag on the board or the backlog while the card is lifted, as letting go outside every column does: the card flies back and nothing moves.
- `get_board` shows no "changed since" marks (a token has no visit), shows no Done column on a later page, and says nothing while a project is being imported. A board visit is recorded in an archived project too.

## Code and GitHub

- A project has at most 20 rules, each moving to one status. A rule has no condition on the repository, the issue's type or the author, and hears only GitHub: there are no rules on time.
- A key added to a pull request's title later moves its issue only at the pull request's next event.
- **On recent code** tries "ready for review" and "review asked" only on pull requests open now, not on past events.
- A rule that keeps failing on an issue gives up after 5 tries; its Recent says "the rule kept failing on it".
- A rule's "Branch deleted" takes the deletion's time as when wilco hears it. A deletion whose first delivery failed and is sent again later from GitHub's Recent deliveries is timed then, so a person's move of the issue made in between does not win over it.

## Customer Service

- Customers sign in only with a link by email, never with a password or Google. A link works once, for 15 minutes, and a session lasts 30 days ([Sign-in](sign-in.md)).
- There is no public form without an account, no request by incoming email, and no reply by answering an email.
- A customer cannot close their own request or change its status, priority or fields: the team moves it.
- Response targets are per project, not per company or priority. Neither clock pauses, working hours know no holidays, and a request's due times are fixed when it arrives.
- An assistant cannot reply to a customer: over MCP, a comment on a request is always an internal note. A comment cannot change from a note to a reply, or back.
- Mail waits in the database and goes through `SMTP_URL`. A send that fails is tried again after 2, 4, 8 minutes and so on, and given up after 8 tries. A mail with a link is given up once its link has expired: 15 minutes for a sign-in or welcome mail, 7 days for an invitation. Sent mail leaves the database 30 days after it was sent, and mail given up 30 days after it was queued, also while mail is not set up; a reply or a "solved" waiting to be sent waits for mail to be set up again.

## The epic's branch

- Keys decide what links: work whose branch, pull request or commits name no issue shows only among the commits that name no issue.
- A merge into the default branch without a pull request is not seen, and a review shows as GitHub last said it, so it can lag until the next push.
- Nothing from before GitHub was connected is known, and of a branch set by hand, the commits that name no issue are known only from when it was set.

## Search and size

- `search_issues` and `GET /api/v1/issues?text=` read every live issue of the projects you can see, without a text index. Measured on 100,000 invented issues in three projects, one search took 37 to 56 ms in the database (about 5 ms at 10,000), when it matched only the title and the key; it now also reads descriptions and live comments and was not measured again. A trigram index on the title alone would not help, because the same search also matches the start of a key.
- A comment, like a description, is sent in one request under the 100 kB body limit of `/api/v1`, so a comment near 50,000 characters of non-Latin text can be refused as too large.

## Files

- Attachments have no virus scan, no quota and no storage other than the volume.
- A file is stored only when its name's kind is one its first bytes allow: PNG, JPEG, GIF, WebP, PDF, MP4, WebM, QuickTime, text, CSV, JSON, ZIP, the office formats, and SVG and HTML as downloads only. A PNG saved as `.jpg` is refused, and HEIC is not taken. A JPEG, PNG or WebP is stored without its metadata.
- A removed file's bytes are kept for ten minutes, so Undo can bring it back.
- Over MCP a token deletes only the files its person added, Owners and Admins included.
- An MCP file link (`/api/v1/mcp-files/…`) is a bearer capability: whoever holds it can use it without signing in, it can appear in a proxy's access log, and it ends after ten minutes.
- A file's link copied into another issue draws nothing there, and a link written inside code counts as a use.
