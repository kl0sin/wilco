# Customer Service: customer companies, a portal and requests

## Why

wilco's product design planned a small service desk in which customers never sign in: a public form, email, and a private link to each request (`2026-11-19-wilco-design.md`, section 12). The owner now wants something closer to how his company works with its clients: the clients have accounts, grouped by their company, and a portal where they see the products they may ask about, raise a request and follow it. The team works the request as an ordinary issue.

His words (2026-12-16), in short: a new role for customers, made differently from the team "aby się nie pomieszało nam na widokach People"; "musimy mieć pewność, że klient nie dostanie żadnych naszych danych, ani na widoku ani poprzez dostępy API"; Customer Service "PER PROJECT", off by default; a customer with several of our products "widzi dashboard i wybiera, do czego składa zażalenie", made "w ładny, estetyczny i nowoczesny sposób. Ale też profesjonalny"; basic information on the project shown to the customer; and, what he missed in Jira as a team member, seeing what the customer sees: "W JIRA to działa jak gówno i finalnie trzeba mieć 2 konta". Customers grouped by company ("aby nie mieć listy np. 1000 klientów"), sign-in by magic link, and an email to the customer when the team answers.

On 2026-12-17 he added the fear that requests from customers "będą gdzieś tam ginąć w czeluści backlogu": they must be marked, show how long they wait and how fast the team usually is, and the pace must be set per project, "Każdy projekt może mieć inne wymagania jeżeli chodzi o support lub wynikające z innych różnic w umowach".

This design replaces section 12's model (customers who never sign in) for v1. The public form without an account and incoming email stay possible later on the same request model.

## What changes, in one paragraph

An organisation Owner or Admin adds **customer companies** and their **customer people** (by email address) in Organisation › Customers, apart from People. A project Admin switches **Customer Service** on for a project (off by default; it cannot be switched on while the installation cannot send email), writes the project's **information for customers**, maps **request kinds** to issue types, and gives **companies** access. A customer person signs in at `/support` with a **magic link**, sees a **portal** (its own slim header, no sidebar) with the products their company may ask about and the requests of their company there, raises a request and follows its conversation. A request is an ordinary issue in the project. On the issue the team writes **internal notes** by default and a **reply to the customer** only on purpose; the customer gets an email when the team replies or the request is solved. Any team member who can read the project can **view the portal as a customer** of a company with access, read-only, without a second account. The portal reads and writes only through a separate, narrow **portal API**; a customer session is refused everywhere else.

## Goals

- A company that supports its own clients can run their requests in wilco: companies, their people, per-project access, a portal, requests, a conversation, an email when the team answers.
- A customer never receives anything of the team's beyond their own company's requests in projects their company may use, those projects' information for customers, and the names of the team members who replied to them. Not on a screen, not through any API, not through live updates, assistants, the CLI or files.
- The team sees what a customer sees, from their own account.
- The portal looks like wilco, calmer: modern, tidy, professional.

## Non-goals (v1)

- A public form without an account; requests by incoming email; replying by answering the email.
- Holidays in working hours; targets per company or per priority; pausing the clock while the team waits for the customer; customers seeing the targets (see "Keeping requests in sight").
- Customer satisfaction ratings, a knowledge base, canned replies, macros.
- Customers on boards, sprints, releases, ideas or any team screen; a customer in People, Members or "assign to".
- Sign-in for customers through Google or a password (magic link only in v1; Google later on the same address list).
- MCP tools and CLI commands for the portal; a customer's own API tokens.
- A customer changing a request's status, priority or fields (they write; the team moves it). Closing one's own request is a non-goal too (my call: the team solves; a customer writes "this can be closed").
- Self-registration of customers or companies.

## Anti-goals (a failure even if it works)

- Any team data reaching a customer session: another company's request, an internal note, an issue that is not a request, a workflow's status names, history events, custom fields, labels, sizes, people's emails, the project's members, other projects.
- A customer session reaching any route outside the portal API and the sign-in routes, even one that would answer harmlessly today.
- A team member sending an internal note to a customer by mistake (the reply must be a different, deliberate action, and look it).
- "View as customer" showing anything the customer would not see, or letting the viewer write as the customer.
- A sign-in that tells a stranger whether an address belongs to a customer.
- Customers mixed into People, Members, mentions, "assign to" or the people pickers.

## Approaches considered

1. **Picked (the owner's choice, 2026-12-16): the portal in the same app, its own shell and its own API.** A lazy route tree `/support` with its own slim header, built from the app's parts. It reads and writes only through `/api/v1/portal/*`, which answers from an allowlist computed for the customer's company. The global guard refuses customer sessions on every other route. "View as customer" is the same portal over the same API in a read-only preview.
2. **The portal as a separate front-end app.** The same data protection (it lives in the API), a smaller bundle for customers; a second build and the shared parts kept in two places. The code is open source, so separating it hides nothing. Not worth the work.
3. **Customers as users with a restricted role in today's app and API (Jira's way).** Every existing endpoint would need a customer filter; one missed is a leak, exactly what the owner ruled out. Dropped.

## Words

- **Customer company**: a client of the organisation ("Northwind Logistics"). Has a name and people. A lone person is a company of one.
- **Customer person**: a `user` of `kind = 'customer'`, in exactly one company. Never in the organisation, never bound to a role.
- **Request**: an issue raised through the portal, in a project with Customer Service on.
- **Reply** (to the customer): a comment the customer sees. **Internal note**: a comment they do not. Every comment written by a team member is internal unless written as a reply.
- **Portal**: the customer's pages under `/support`.

## Who manages what

- **Organisation › Customers** (Owner and Admin of the organisation; my call, as they manage People): companies (add, rename, archive), their people (add by email address and name, disable, remove; after adding, "Copy the portal address" and "Email them the portal address"), and which projects each company may use (the same access as below, seen from the company).
- **Project › Settings › Customer Service** (project Admins, which includes organisation Owners and Admins): the switch, the information for customers, request kinds, the companies with access, and who hears about requests (pick from existing companies; adding a new company stays in Organisation › Customers).
- A customer person's address key follows the invitations design's rule (`2026-12-14-wilco-sign-in-invitations-design.md`, "address key"): unique among customer people, and it must not be the address of a team member (`kind = 'internal'`) or an open invitation, and the reverse: inviting a team member with a customer's address is refused. One address is one kind of account.
- A company's people see every request of their company in the projects the company may use (owner, 2026-12-16).
- Removing a person disables their account and takes them out of the company; their requests keep their name. Adding the same address again, to any company, brings that account back (my call). A former customer's address cannot be invited to the team in v1 (a known limit: one address is one kind of account).

## Sign-in for customers

- The link in the email opens a page "Sign in to <organisation>'s support" with one button; the session starts only on that click, so mail scanners that open links (Safe Links, Mimecast) cannot use it up. A link from an email to a request leads there after sign-in.
- `/support/sign-in`: an email field and "Send me a link". The answer is the same whatever the address: "If this address may use <organisation>'s support, a link is on its way. It works for 15 minutes." (my call: 15 minutes, single use).
- The link signs the person in only when the address is a customer person who is not disabled, whose company is not archived. A team member's address never gets a link (team members keep Google; the email-link route refuses internal accounts).
- Built on Better Auth's magic-link plugin; the token is stored hashed in `verification`; rate limits per address and per client address. Sessions of customers last 30 days (my call), revoked when the person is disabled or removed or their company archived (`still-active.ts` already revokes on disable).
- Refused states the portal shows: a used or expired link ("This link has expired. Send a new one."); a disabled person (said as "This address cannot sign in. Ask your contact at <organisation>.").

## Email

- wilco starts sending email, for Customer Service only: the sign-in link, "The team replied to your request", "Your request is solved". Plain text with a light HTML version, the organisation's name, the request’s number and title and a link to it on the portal; no tracking pixels, no team member's email address anywhere (From is `MAIL_FROM`).
- Set up by the installation: `SMTP_URL` (for example `smtps://user:pass@smtp.example:465`) and `MAIL_FROM`, in `.env` and `deploy/compose.yml`, documented in `docs/self-host/settings.md`. Without them the project switch is disabled and says why ("This install cannot send email yet. Its administrator sets SMTP_URL and MAIL_FROM."), and the organisation's Customers page says the same once.
- Who gets them (my call): the "replied" email goes to the requester and to every person of the company who has written on the request, and carries the reply's text with a link (the text is public to them anyway). The "solved" email goes to the same people once each time the request enters the done category from outside it, whatever moved it; it names nobody and quotes nothing ("Your request 14, <title>, is solved."), as the move may come from an internal note, a rule or a merge.
  - **2026-12-21:** the "solved" email goes once each time the request enters the done category **and its fix has shipped**: at once with the project setting "When it is Done" or for a closed (won't-do) request, else when the release holding its fix ships. See `2026-12-21-wilco-cs-solved-when-shipped-design.md`, "Telling".
- Sending is a queued job with retries (a table `mail_outbox`, my call: survives a restart, a failed send is retried with backoff and visible to Owners on the Customers page as "Some emails could not be sent"). The text of a mail never includes an internal note. A sent mail is removed 30 days after it was sent, and a mail given up (after its eighth failure, or a sign-in link that expired before it went) 30 days after it was queued, so no recipient's address is kept for good (minors round 3). While mail is turned off, a pass still gives up a sign-in or welcome mail whose link expired and does this removal; a reply or a solve waits for mail to be on again (minors round 5).

## The separation, in the API

This is the core of the feature and the reviewer's first concern.

- **The global guard refuses customer sessions** (`auth.guard.ts`): any route not marked `@Portal()` answers 403 to a session whose user is `kind = 'customer'`, before the route runs. Today a customer would already fail for lack of an organisation role; the explicit check makes it a rule rather than an accident.
- **The portal guard**: routes marked `@Portal()` accept only a customer session (or a team preview, below) and attach `PortalCaller { personId, companyId, preview: boolean }`. A team session without preview is refused there, so the portal API is never a second way in for the team either.
- **Everything else a session can reach** refuses a customer: live updates (`/api/v1/live`), attachments outside the portal, help, MCP (`/mcp`), OAuth authorisation and tokens, the CLI's sign-in, API token creation, the dev routes.
- **A test proves it for every route**: an e2e spec walks Nest's router for every registered route and calls it with a customer session; each must answer 401 or 403 unless it is a portal or sign-in route. A new route added later without thought fails this spec.
- **Allowlisted output**: portal responses are built by their own mappers from explicit columns, never by spreading a row or reusing the team's DTOs. The contracts for the portal live in their own file (`packages/contracts/src/portal.ts`).

## The portal API

All under `/api/v1/portal`, all scoped to the caller's company and the projects it may use with Customer Service on:

- `GET /me`: the person's name and face, the company's name, the organisation's name.
- `GET /projects`: the projects the company may use, each by the name customers see, with its information for customers and its request kinds (label and one-line description; never the issue type behind it).
- `GET /requests?project=KEY`: the company's requests, newest activity first: the request number, title, the project, who raised it (name), the state in words, who wrote last and when.
- `GET /requests/:number`: one request: what the customer wrote (the issue's title and description, with the files they sent with it, see below), the conversation (the customer side's messages and the team's replies, never notes), the state in words.
- `POST /requests`: project, kind, title, description, attachments. Creates the issue with `created_via = 'portal'` (a new channel value), the kind's issue type, the project's default status and priority, the reporter = the customer person.
- `POST /requests/:number/replies`: the customer writes; their reply is a public comment.
- Attachments: upload and read only for a request of the caller's company, and only files the customer side sent or files on a team reply. Files the team adds to the issue's description are never shown.

**What the customer sent is the issue's** (owner, 2026-12-17, replacing a copy kept as sent): one source, no logic around it. The title and the text a customer writes in New request are the issue's title and description, and the portal reads them from the issue. On a request the team cannot change either: the API answers 409 `request_text_locked` (the web, MCP's `update_issue` and a file added to the description alike), and the issue page shows the title as text and the description with no Edit, under one line: "The customer wrote this. Link a new issue for the team's own work." Everything else (status, fields, links, comments, files) is the team's as on any issue, so nothing the team adds reaches the customer. The files a customer sends with New request are the issue's attachments, shown by the description's file strip in a group of their own under the team's, headed by who sent them ("From the customer: Lena P., Northwind Logistics"); a file sent with a later message stays on that message's comment. The customer writes the description and their replies in the team's description editor (Markdown, no mentions); a picture goes in through Attach files, as pasting needs a request to hold it before Send. The Activity keeps one line of the customer raising it in the portal.

**A solved request** has no reply box in the portal; instead "Need more help with this? Raise a new request" opens New request with a line naming the earlier request (my call: no reopening logic in v1).

**2026-12-21:** a solved or closed request keeps its reply box for 7 days after its customer was told, to midnight after the seventh day in its zone (2026-12-22); a message then brings it back to the team's queue. After the week the foot above stands. See `2026-12-21-wilco-cs-solved-when-shipped-design.md`, decision 3 and "The portal (Lena P.)".

**The state in words**, never a workflow's status names (they are internal): "Solved" when the issue's status is in the done category, or "Closed" when it got there with a resolution of the won't-do kind; otherwise "The team replied" when the last public comment is the team's (it never claims the customer owes an answer); otherwise "With the team".

**2026-12-21:** a Done request whose fix is on its way reads "Fixed, on its way" (the team's words "Fixed, not out yet"), and "Solved" only once its customer was told; a Done request whose customer wrote after Done reads "With the team". See `2026-12-21-wilco-cs-solved-when-shipped-design.md`, "Told, stored once".

**No team numbering reaches a customer** (reviews; owner, 2026-12-17): a request has a number per company ("Request 14", `service_request.number`, counted per company), shown in the portal, in emails and beside the issue key on the team's issue page. The portal never shows an issue key, and shows each project by its "name customers see" (`project_service.public_name`, default the project's name), never its key.

A customer request whose issue is moved to a project without Customer Service, or deleted, or whose company loses access, disappears from the portal (the API answers 404, my call: the same answer as an unknown key).

## Data

- `customer_company`: id, organisation, name, short_name (optional, for the marks; the name when empty; owner 2026-12-17), created_at, archived_at.
- `customer_person`: user_id (a `user` of kind customer), company_id, added_by, created_at. A person is removed by deleting this row and disabling the user (their requests keep their name).
- `customer_company_project`: company_id, project_id, granted_by, granted_at.
- `project_service`: project_id, enabled (default false), public_name (optional), info (Markdown, short), support_hours (text), contact (text), link (url, optional), first_reply_target_minutes and solve_target_minutes (both null by default), working_hours (jsonb, null for around the clock: days of the week, from, to), time_zone (null for the organisation's), version.
- `project_service_watcher`: project_id, user_id (a team member), added_by, added_at.
- `service_request_kind`: project_id, id, label, description, issue_type_id, position. A project needs at least one kind to switch on (my call); the switch offers to create the three defaults ("Something is broken" → Bug, "I have a question" → Task, "I'd like something new" → Story or the project's nearest types).
- `issue`: `requester_id` (the customer person) and `customer_company_id`, both null for a team issue; `created_via` gains `'portal'`.
- `service_request`: issue_id, company_id, number (unique per company), created_at, waiting_since (null while the team spoke last), first_reply_due_at and solve_due_at (null without a target), first_replied_at, first_reply_minutes and solve_minutes (in the target's clock, written when they happen), late_notified (which targets already sent their For you entry). Its words are the issue's title and description (migration 0041 moved the title and message of earlier requests onto their issues and dropped the columns); the files the customer side sends keep a flag on `attachment` (`from_customer`).
- `issue_comment`: `visibility` (`'internal'` default, `'public'`). A customer's comment is always public. Editing keeps the visibility; changing a comment's visibility is not offered (my call: write a new reply instead).
- `mail_outbox`: id, to, subject, text, html, kind, issue_id, attempts, next_attempt_at, sent_at, last_error.

The application role gets the grants it needs in the migration, as earlier migrations do.

## The team side

- **The issue page of a request**: under the title, the customer and their company ("Raised by Lena P., Northwind Logistics, through support"), and "View as customer". The composer has two modes, **Internal note** (the default, as today) and **Reply to customer**; the reply mode looks different (its own label and button "Send to Lena P.", a quiet line "Lena P. and Northwind Logistics will see this and get an email") so nobody sends a note by mistake. In the timeline a reply carries the label "The customer sees this" (a label, not a read receipt); a customer's own comment shows their company. Mentions work only in internal notes (my call: a reply never notifies a team member by an @ the customer would see).
- **Finding requests**: the issue list and board get a filter "From customers"; the marks, the waiting time and the project's "Customer requests" queue are in "Keeping requests in sight" below. **Who hears about requests** (owner, 2026-12-16): the project's Customer Service settings keep a list of team members to notify, set by project Admins, and any team member who can read the project can add or remove themselves ("Notify me about requests" on the settings page and on the project's "From customers" filter). Everyone on the list follows each new request when it arrives, so a new request and every later message from the customer reach them through For you, as comments do today. Leaving the list does not unfollow requests already followed. The requester is not a follower (not a team member).
- **Organisation › Customers**: the companies as a list (name, the faces of a few people, the projects), a company's page with its people and projects, add a person by email and name, disable and remove. No totals.
- Switching Customer Service off, taking a project from a company, archiving a company and removing a person each ask first, saying what the customers lose.
- **Project › Settings › Customer Service**: the switch, the information for customers, the kinds, the companies with access, and "View as customer".

## Keeping requests in sight

A request is an ordinary issue, so it lands in Issues, the backlog and the board among the team's own work. Four things keep it from getting lost there (owner, 2026-12-17).

- **The mark.** Every request carries its company's short name as a quiet mark ("Northwind") on the board card, the backlog row, the issue list row, the issue page and For you. Never orange; not a label (nobody can take it off). The screens stay as they are today; only the mark and the time are added (owner, 2026-12-17, prototype round 3):
  - On a board card (option B): the mark on the key row, the time as a chip on the chip line right after "Blocked by". On a full line the labels give way first, then the stuck chip, then the time takes its short form ("By Mon 09:12"); the mark and the time never go.
  - On a backlog or issue list row: the mark and the time take the place the row gives to labels, right after the title, before the labels; the labels give way first (to "+N", then nothing), the title stays on one line. Below 640 px they follow the title's last word, as a row's epic glyph does.
  - The issue list and the backlog get "From customers" at the end of their filter bar.
- **Waiting.** One time per request: with targets the due time below replaces it. "Waiting 2 days": the time since the oldest customer message the team has not answered with a reply (the request itself is the first such message). It shows on the card, the row and in the queue, and goes away while the team spoke last; the customer's next message starts it again. Internal notes and status moves do not stop it. It is plain elapsed time, in words.
- **The queue.** "Customer requests" in the project's sidebar (only while Customer Service is on), beside Issues, Backlog and Board, with no count. Open requests in two groups: "Waiting for the team" (by one key, the due time, or for a request without one the moment it started waiting, earliest first: late requests lead, and a request older than the project's targets sorts by how long it has waited, owner 2026-12-17) and "The team replied" (newest activity first). Each row: the key, the title, the company, who raised it, who has it, and the waiting or due time. A company filter, and "Notify me about requests" in its header. Solved requests are not in the queue; the issue list's "From customers" filter finds them.
- **The pace.** One line in the queue's header and beside the targets in settings: "Last 30 days: first reply in 3 h · solved in 2 days · 9 in 10 on time". Medians over the requests that got their first reply or were solved in the last 30 days; "on time" only when the project has targets; "Not enough requests yet to show the pace." under 5. A ratio, never a total that grows.

**Targets, per project** (owner, 2026-12-17). Project › Settings › Customer Service › Response targets, set by project Admins, both optional and empty by default:

- "First reply within" a number of hours or days; "Solved within" a number of hours or days.
- "Count" either "Working hours" (the days of the week, from and to, and a time zone, default Monday to Friday 09:00 to 17:00 in the organisation's zone) or "Around the clock". In working hours a day is one working day (3 days from Friday 16:00 is Wednesday 16:00). Holidays are not counted in v1.
- **The clocks.** The first-reply clock runs from the request's arrival to the team's first reply; solving the request stops it too. The solve clock runs from the arrival to the request entering the done category. Neither pauses in v1 (my call: a pause on "the team replied" would let one "we are on it" stop the clock; a deliberate "waiting for the customer" pause can come later).
- **Due times are fixed when the request arrives** (my call, as a contract is read at the time): `service_request` keeps both due times, and a change of targets applies to requests that arrive after it. The time a target took is kept when it is met (in the target's own clock), so the pace line and "on time" are medians and ratios over stored numbers.
- **What shows.** Without targets: the waiting time. With them, until met: "Reply due in 3 h", "Solve by Thu 16:00"; in the last quarter of the target (at least the last working hour) the due time turns orange, as something is about to happen; once passed: "Reply 2 h late" in the danger tint, as the blocked chip. A met target shows nothing on cards; the issue page says "Replied in 2 h, target 4 h" under the customer line.
- **Late.** When a request passes a target, the people on "Who hears about requests" and its assignee get one For you entry for that target ("DSP-231, Northwind's request, is late for its first reply"). Nothing is sent for "due soon".
- The portal never shows targets or due times (my call: the project's information for customers has its own "support hours" text).
- A request moved out of the project, or whose project switches Customer Service off, leaves the queue and its clocks stop showing.

## View as customer

- From the project's Customer Service settings or from a request's issue page, a team member who can read the project chooses a company with access (and, from a request, that request's person is chosen already) and opens `/support?preview=<company>[&person=<person>]` in a new tab; from a request's issue page it opens that request, `/support/requests/<number>?preview=<company>[&person=<person>]`, as the approved prototype does (UX reviews, 2026-12-17).
- The portal then calls the portal API with the team member's own session and a preview header naming the company (and person). The portal guard accepts it only when the caller is a team member who can read every project shown, computes exactly what that company's person would get, and refuses every write (405, and the portal hides the composer and "New request").
- A quiet bar across the top says "You are seeing <company>'s support as <person> sees it. Nothing can be sent from here." with "Back to wilco". The page is otherwise the customer's page, pixel for pixel; that is the point.
- The preview only ever narrows: projects the team member cannot read are left out, and the bar then adds "Products you cannot see are left out." (builder check, my call: cut down rather than refused, so a project lead can preview their own product).

## Assistants and the CLI

- A customer cannot authorise an assistant or the CLI, and has no API tokens.
- Text written by a customer (a request's title and description, their comments) is marked as untrusted in MCP tool output, as the product design planned for outside text (section on MCP); the mark follows where the text came from.
- The team's MCP tools see a request as an issue with `requester`, `customerCompany`, `waitingSince` and its due times, and each comment's `visibility`. Writing a reply to a customer through MCP is not offered in v1 (my call: a reply is a deliberate act in the app). So a comment written through MCP or the CLI on a request is an internal note, and every place says it (role scan fix, 2026-12-20): `add_comment`'s description, its answer ("Added an internal note on DSP-47 (…). Lena P. (the customer) does not see it; replies to the customer are written in the app."), `add_attachment`'s description and answer for any file on a request (a comment there is an internal note; the files under the description are the team's, the portal shows only a reply's own files), both structured answers' `hiddenFrom` (the requester, else the company; null on a team issue), and the CLI's printed line.

## The look

From the approved prototype `.superpowers/prototypes/customer-service/` (round 3, approved 2026-12-17): the portal's dashboard is option C, the board card option B; the backlog, issue list and board are today's screens with only the mark, the time and the filter added. The portal uses the app's tokens and parts with its own slim header (the organisation's name, the person's menu), the page widths of the app, light and dark, and the UI rules in `CLAUDE.md`.

## Testing

- The every-route spec above (API e2e).
- Portal API e2e: two companies, two projects, a project without Customer Service, internal notes, history and custom fields present; a customer of company A sees exactly A's requests in A's projects with Customer Service on, never a note, a field or a status name; replies, attachments, refused writes in preview, a disabled person and an archived company refused, a request moved out of the project gone.
- Working time: one module that adds working minutes to a time and measures working minutes between two times, unit-tested across a weekend, a day's edges, a time zone and a daylight-saving change.
- Targets and the queue (API e2e): due times fixed at arrival, a target change leaving earlier requests alone, waiting set and cleared by customer messages and team replies (notes do not clear it), the late For you entry sent once, the pace with fewer and more than 5 requests.
- Sign-in: link for a customer, none (same answer) for unknown and internal addresses, single use, expiry, rate limits.
- Email: the outbox is written in the same transaction as the reply or the solve; a fake SMTP in tests.
- Flows: the portal (sign in through the dev route, dashboard, new request, conversation), the team's reply vs note, the Customer requests queue and the marks on the board and backlog, the response targets, View as customer, Organisation › Customers, the project's Customer Service settings; styleguide categories for the new parts.

## Calls made while writing (the owner may overrule)

Approved by the owner on 2026-12-17 ("Super. Zajebiście" to the list): dashboard C, card option B, a short name per company, per-company request numbers, targets per project only, a request without a due time sorted by its waiting time.

- Per-company request numbers and a "name customers see" instead of issue keys and project names (reviews of the prototype, 2026-12-16).
- The composer keeps a separate draft per mode, and the keyboard shortcut sends internal notes only; a reply needs its button.

- Targets per project only (not per company or priority), no pause of the clocks, due times fixed when a request arrives, no holidays, customers never see targets, late (not "due soon") sends For you.

- Organisation Owners and Admins manage companies and people; project Admins give companies access to their project.
- Magic link only for customers in v1, 15 minutes, single use; sessions 30 days.
- Customers cannot close their own request; the team solves.
- A team member's name and face show on their replies to the customer.
- At least one request kind to switch on, with three offered defaults.
- No visibility change on an existing comment; mentions only in internal notes; no MCP reply tool in v1.
- Email through `SMTP_URL` and `MAIL_FROM` with an outbox table and retries.

## What is left to the builder

How the portal's route tree and shell are split into components; the exact mappers; the Better Auth plugin's wiring; the mail library (`nodemailer` is the obvious one); how late is noticed (a job on a timer, or on read; the For you entry is sent once either way); the card's chip order beyond what the prototype fixes; migration numbers; the exact copy beyond what the prototype fixes.
