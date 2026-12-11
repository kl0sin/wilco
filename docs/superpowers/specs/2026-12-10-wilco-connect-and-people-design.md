# Connect until connected, and People for Owners and Admins

Date: 2026-12-10. For 0.1.1. The owner's ask (2026-12-09): "Connect your assistant" set apart until the person has connected; on People, Owners and Admins see when each person was last here and whether they have an assistant, and anything else useful to them. Prototype: `.superpowers/prototypes/assistant-and-members/index.html` (three rounds; shots in `shots/`, round 2 `v2-*`, round 3 `v3-*`).

## The three rounds and his picks

- **Round 1** (shots `connect-*`, `people-*`). Connect: A, the row's words in ink and its beacon's waves dimming in turn; B, a dot at the row's end; C, "Not connected yet" as a second line. People: A, Last seen and Assistant as two columns; B, one quiet line under the email. His answer: the row wants colour, no caption; People's columns read as "info forced in", the Owner's row spreads out.
- **Round 2** (`v2-*`). Connect: A orange with waves, B a blue glyph with ink words, C orange and still. People: A a meta line under the name with selects, B a details pane, C the meta line with the role as quiet words. His answer: "they still do not invite ... a coloured accent on the icon does not catch the eye; People rather average".
- **Round 3** (`v3-*`). Connect: A a filled button above Help, B a filled button under Search, C an orange button in the headers of For you and Projects. People: A a real table with sorting and filter chips, B the list with a "Needs a nudge" rail, C a board of people. His pick: "Ok, zgodnie z rekomendacjami. Ma to sens." (as recommended: Connect B, People A).

## 1. Connect: the ink button under Search (round 3, B)

**Who.** Everyone, until one of their own assistants has connected: an assistant finished signing in through OAuth (the assistant itself trades the code for the token, so a sign-in token exists only once it connected), or a token of theirs was used (`last_used_at`). Only a live connection counts: a revoked or expired token connects nobody, so the button comes back when all of a person's connections have ended, and People shows such a person under No assistant yet (the owner, 2026-12-10: "są one oznaczone jako ended bo dałem revoke. Czyli nie jestem podłączony nigdzie."). `GET /api/v1/me` carries `assistantConnected`; unknown (an older answer) counts as connected, so it never shows by mistake.

**What.** The product's ink button across the sidebar's width, right under "Search or jump to", the beacon in the box where the rows' icons sit and the words "Connect your assistant". Folded to icons, a filled square in the icons' column, named by its words and the rows' tooltip. In the phone menu, at its top, above the search (the sidebar draws it there below 900 px). While it shows, the plain "Connect your assistant" row under Workspace is gone, so there is one link at a time; once connected the button goes and the row is back. The classes are written out (`wl-btn wl-btn--ink wl-connect`), so the button directive stays out of the initial bundle.

**The motion, an exception to principle 4.** The owner asked for a subtly animated button, so the beacon sends: the inner pair of waves grows out of the centre and shows, the outer pair 300 ms later, both hold and fade as they grow a little, one calm cycle of 2.8 s (`--dur-send`, `--dur-send-step`, `--curve-move`). Transform and opacity only, on the glyph's own wave paths (split into the centre, the inner and the outer pair in `shell-icon.ts`). At rest while `/connect` is the page shown, and under reduced motion. Recorded as the second exception in `docs/design/design-system.md` principle 4 and in its 4.2 shell row.

**Going plain without a reload.** The connect page reads the session again, once per visit, when its list holds a sign-in or a used token while the session still says no (the moment it says "Connected as …"). And the sidebar reads the session again when the window gets focus while the button shows, so a person who connects from a terminal sees it go when they come back. That read (`SessionStore.recheck`) keeps only an answer that is the same person's session and only while no other read has started; a failed read changes nothing, so the page never goes to an error or to signing in on a focus.

**Contrast.** Light: the ink fill 15.6:1 on the sidebar, its words 17:1. Dark: the fill 2:1, its ring (`--ring-ink`) 3.3:1 and its words 9.1:1, as every ink button.

## 2. People for Owners and Admins: a real table (round 3, A)

**Who.** An organisation Owner or Admin, exactly as the email is today. A Member sees the page as before, a list of names and roles, and the API never sends them the facts: `GET /api/v1/users` and the answers of a role change, disable and enable carry `lastSeenAt`, `assistant`, `projects` and `joinedAt` only for Owners and Admins; for a Member the keys are absent.

**The columns.**

- **Person**: the face, the name, "You", a quiet "Disabled 12 Nov" chip, the email.
- **Role**: quiet words with a chevron that open the role menu (the select's property look, `snug`, in the body's type). The roles the viewer may give are offered. Where none may be (the last active Owner's own row, an Owner seen by an Admin) every role is shown, the others quiet, and the reason is said only inside the menu, after the roles ("You are the only active Owner. Make someone else an Owner before you change your role.", "Only an Owner can change an Owner."). A disabled person's role is plain words; More has Enable.
- **Last seen**: "Today" with a small green dot (`--chip-ok`; never without the word), "Yesterday", "3 days ago", "2 weeks ago" (within four weeks), then the day ("11 Nov", with the year when not this one); "Never signed in". Counted on the viewer's calendar.
- **Assistant**: a generic mark for its kind (a desktop for Claude Desktop, a terminal for the rest) and its name as the connect page names it ("Claude Code", "Codex", what an unknown client calls itself); "No assistant yet".
- **Projects**: up to three project tiles, where the person was active last first, and "and more"; "Every project" for an Owner or Admin; "No projects". See section 3.
- **Joined**: the day they first signed in.

**Sorting.** A header is a button; pressing it sorts by its column in the column's natural order (A to Z, Owner first, seen most recently first, assistant A to Z, projects: "Every project" first, then by the keys shown, newest first), pressing it again turns it round; `aria-sort` on the header. An empty cell sorts last either way. Default: Last seen, most recent first.

**Filters.** Chips on the header's filter line, beside the search: Everyone, No assistant yet (and not disabled), Not seen for 2 weeks (no visit in the last 14 days or never, and not disabled), Disabled. A chip that keeps nobody says so in a sentence ("Everyone has connected an assistant.", "Everyone was here in the last two weeks.", "Nobody is disabled.") with Show everyone. They are not in the address (default taken: the search is, the chips are a passing view).

**Emails** break only before "@" or "." (a `<wbr>` there, `overflow-wrap: normal` on the line), never inside a word; Person takes 27% of the table and Projects 19% (round 4: three tiles and "and more" on one line at 1440; nearer the 960 px edge "and more" goes under the tiles), as Role and Joined are at their least at the 960 px edge.

**Narrow.** Under 960 px of sheet (`@container sheet`, the breakpoint the split layouts and the releases use, so a sheet narrowed by the sidebar stacks too: at 1024 with the sidebar open the seven columns broke emails mid-word) each person becomes a block: the person on top, More at its corner, then label and value pairs (the headers become the labels) in an auto-fill grid, two or three to a line on a wide stack and one at 390, whole words, nothing scrolling sideways. The header row goes with its sort buttons, so a stacked table keeps the default order (Last seen, most recent first) and no hidden button is a Tab stop.

## 3. Projects on People (round 4, A)

Round 4 (`v4-*`, section "3 · Projects on People" of the prototype) asked how a person's projects should read once there are many of them. His pick: "opcja A jest jak najbardziej spoko".

- **The cell.** Up to three of the app's project tiles (24 px), the project where the person was active last first. Past three, the words "and more", never a number (a count that grows with data). Tiles and words are one quiet button with a small chevron; its name is "Projects of Olek B.: YRD, DSP, DPF and more" (the keys the tiles draw, as the list sends no names).
- **The popover**, "Projects of Olek B.": every project with its tile, name, key and the person's role there (Viewer, Member, Admin), most recent first, each a link to the project. Past eight projects it has "Find a project" at the top (by name or key, "No project matches"), which takes the focus; else the panel does. Escape or a click outside closes it and the focus goes back to the button. It opens below the button, or above when there is no room below (a phone), and is at most the screen's width less its margins. It is never taller than the larger side's room, measured when it opens: the list gives way and scrolls, so the panel never covers its own button. Tab goes round inside a list (Find, then the projects); a panel with nothing to tab to (the note, or while it loads) closes on Tab. Its rows are asked for when it opens ("Loading the projects…", "The projects could not be loaded." with Try again).
- **An Owner or Admin of the organisation** is Admin in every project by that role, so the cell reads "Every project"; its popover says why ("An Owner of the organisation is Admin in every project.") with no rows. The prototype's `pop-anna` shot shows rows; the brief settled on the note.
- **Someone in none** reads "No projects", which is not a button.
- **Order.** The person's latest event in the project (`issue_event.actor_id`, so what they did through one of their tokens counts as theirs), else the day the binding was made; then by key. One order for the cell and the popover, so the first three agree. Index `issue_event_actor` (migration 0034) makes it one probe per binding.
- **The answer stays small.** `GET /users` carries up to three keys and `moreProjects`, a yes or no. `GET /users/:id/projects` gives every one (`key`, `name`, `role`) to an Owner or Admin alone; anyone else is refused 403 before the person is looked up, so it says nothing of who exists; an unknown person is 404 to an Owner or Admin.
- **Sorting** by Projects puts "Every project" first, then by the keys shown, "No projects" last.
- **Stacked and at 390** the same button stands in the Projects line, "and more" under the tiles; the pairs keep to the top of their line, so a Projects of two lines leaves its neighbours in place, its label by the tiles.

## Data

- `user.last_seen_at` (migration 0033). Everyone who signed in before it gets the latest of their sign-up and their sessions' last renewal; a placeholder from a Jira import stays null.
- **"Seen" is a visit in a browser.** The auth guard stamps it on a request with a session it lets through, at most once an hour per person: Better Auth reads the column with the session (an additional field), so the guard writes only when the hour has passed, and the update's own condition makes two tabs write once. It never throws. An assistant's use is not a visit: it shows as the assistant.
- **The assistant** is the person's token with the latest use (a sign-in not used yet: when it signed in), among those that connected. The server works out its name and sends only that: what its MCP client called itself (`last_client`, as people know it: `clientDisplayName` in the contracts), else the client it registered as without " (wilco)", else none, and the table says "An assistant". Never the token's own name: its owner may write anything into it ("Olek private laptop"), and as in the audit log it is never shown to anyone else.
- **Projects** are the projects the person has a binding in (added on the project's Members page, or the creator's), archived ones and Ideas boards left out, where they were active last first (section 3); organisation-wide access without a binding is not listed. **Joined** is `user.created_at`, the first sign-in.

## Defaults taken

- An Admin looking at an Owner gets the role menu with the reason inside it, as the last Owner does, rather than plain words.
- "Not seen for 2 weeks" counts "Never signed in"; it leaves disabled people out, as "No assistant yet" does.
- Sorting and the chips live in the page, not the address.

## Not done

- No totals or counts anywhere, by rule.
- Copy connect link for a person (round 3, B and C) was not built: it is not part of A.
