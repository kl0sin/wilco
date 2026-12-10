# Connect stands out, and People for Owners and Admins

Date: 2026-12-10. For 0.1.1. The owner's ask (2026-12-09): "Connect your assistant" highlighted until the person has connected; Owners and Admins see on People when each person was last here and whether they have an assistant. Prototype: `.superpowers/prototypes/assistant-and-members/` (shots in `shots/`), recommendation A and A. The owner had not chosen when this was built, so A and A were taken as the defaults; each is one switch to change (below).

## 1. Connect stands out until connected

**Who.** Everyone, until one of their own assistants has connected: an assistant finished signing in through OAuth (the assistant itself trades the code for a token, so a sign-in token exists only once it connected), or a token of theirs was used (`last_used_at` set). Revoked and expired tokens count: the person has connected once, and that stays true. Someone else's assistant never counts.

**What (option A, "the beacon sends").** The row's words in ink, one step above their neighbours; the beacon glyph's inner pair of waves, then the outer, dim to 0.15 and come back once every 5 s (`--dur-send`, `--curve-move`). Opacity only. No orange (nothing is about to happen here, and the brand beacon and For you's mark already use it), no tint, edge or glow. At rest while `/connect` is the page shown. Under reduced motion nothing moves and the ink words stay. The same open, folded and in the phone menu, since the glyph that moves is Connect's own; the slim top line at 390 px is unchanged. A screen reader hears "Connect your assistant, not connected yet".

**After connecting.** A plain row again. `GET /api/v1/me` carries `assistantConnected`. The connect page reads the session again, once per visit, as soon as its list holds a sign-in or a used token while the session still says no: that is the moment it says "Connected as …" (both the steps and the token way), so the row goes plain without a reload.

**The other options** (prototype): B, a small ink dot at the row's end whose ring opens and fades (reads as "unread", beside For you's mark); C, "Not connected yet" as a second line (breaks the 36 px grid). To swap: the class `wl-sends` in `shell.css` is the whole look; the sidebar sets it in `sidebar.html`.

## 2. People for Owners and Admins

**Who.** An organisation Owner or Admin, exactly as the email is today. A Member sees the page as before, and the API never sends them the facts: `GET /api/v1/users` and the answers of a role change, disable and enable carry `lastSeenAt` and `assistant` only for Owners and Admins; for a Member the keys are absent (null means "none").

**What (option A, two columns).** Between the name and the role: "Seen today", "Seen yesterday", "Seen 3 days ago", "Seen 2 weeks ago", then the day ("Seen 11 Nov"), or "Never signed in"; and the assistant used most recently, "Claude Code, used today" with Connect's glyph, or "No assistant yet", quieter and without it. On a sheet under 1000 px, and on a phone, the same words go under the email as one quiet line (option B's), each part whole. No totals. The days are counted on the viewer's calendar (`daysAgo` in `ui/format/relative-time.ts`): within a week in days, within four weeks in weeks, then the day.

**The other option** (prototype): B, the quiet line under the email at every width. To swap: `PersonRow` sets the class `cols` when the facts are there; without the class (`row.css`) the line is the row's.

## Data

- `user.last_seen_at` (migration 0033). Everyone who signed in before it gets the latest of their sign-up and their sessions' last renewal, so nobody reads "Never signed in" on the day of the upgrade; a placeholder from a Jira import stays null.
- **"Seen" is a visit in a browser.** The auth guard stamps it on a request with a session that it lets through, at most once an hour per person: Better Auth reads the column with the session (an additional field), so the guard writes only when the hour has passed, and the update's own condition makes two tabs write once. It never throws. An assistant's use is not a visit: it already shows in the assistant column ("Claude Code, used today"), so a person who works only through an assistant reads, truthfully, "Seen 3 weeks ago · Claude Code, used today".
- **The assistant** is the person's token with the latest use (a sign-in not used yet: when it signed in), among those that connected (above). Its name: the name its MCP client gave itself (`last_client`, shown as the connect page shows it: "Claude Code", "Claude Desktop", "Codex"), else the name "Your connections" gives it (a sign-in's registered client without " (wilco)", else the token's own name). A token's own name is free text its owner typed: Owners and Admins may read it here.

## Not done

- Nothing more on People for now. Proposals for the owner are in the delivery's report.
