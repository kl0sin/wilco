# Customer Service, the web: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The screens of Customer Service, built to the approved prototype: the customer's portal under `/support` (sign-in, dashboard, new request, a request's conversation, the read-only "View as customer"), Organisation › Customers, Project › Settings › Customer Service, the team's issue page of a request with its two composer modes, the company mark and the time on the board, backlog, issue list and For you, the "From customers" filter, and the "Customer requests" queue.

**Architecture:** The portal is a lazy route tree `/support` with `data: { bare: true }`, its own slim header, its own client (`PortalClient`, which knows the preview and sends a 401 to the portal's sign-in) and its own store; it never loads the team session. The team's screens extend today's parts: the mark and the time are two `ui/` atoms fed by the API's `customer` field on every list item, the time's words one pure function. Every new part is in the styleguide, in a new category `support` for the portal and in the existing categories for the team's parts.

**Tech Stack:** Angular 22 (zoneless, signals), Tailwind 4 with the `tw` prefix, @angular/cdk, zod/mini contracts, Vitest through `ng test`, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-16-wilco-customer-service-design.md` (approved 2026-12-17). Read it whole before Task 1. The look is the approved prototype, round 3: `/Users/m.klosinski/_Projects/wilco/.superpowers/prototypes/customer-service/` (`index.html` explains each screen; `app.js` and `cs.css` hold the look; `shots/` has pictures). Serve it with `python3 -m http.server 4400 --bind 127.0.0.1` from `/Users/m.klosinski/_Projects/wilco/.superpowers/prototypes/` and open `http://127.0.0.1:4400/customer-service/app.html?s=<screen>&…&theme=light|dark`; each task names its addresses.

**Consumes the API plan** (`2026-12-17-wilco-customer-service-api.md`, landed on `main` before Task 1): contracts `portal.ts` (`portalMeSchema`, `portalProjectSchema`, `portalRequestRowSchema`, `portalRequestSchema`, `portalMessageSchema`, `portalFileSchema`, `portalStateSchema`, `createPortalRequestSchema`, `createPortalReplySchema`), `customers.ts` (company, person, list with `mail`), `service.ts` (`projectServiceSchema`, `updateProjectServiceSchema`, `workingHoursSchema`, `requestKindSchema`, `requestClockSchema`, `requestMarkSchema`, `queueSchema`, `queueRowSchema`, `paceSchema`), `issueListItemSchema.customer`, `issueSchema.request`, `commentSchema.visibility` and `.customer`, `createCommentSchema.visibility`, `ProjectDetail.customerService`, For you's `issue.customer` and the `late` act with `target`, `viaSchema` `'portal'`; routes `/api/v1/portal/{hello,sign-in,me,projects,requests,requests/:number,requests/:number/replies,requests/:number/files,files/:id}`, `POST /api/auth/sign-in/magic-link`, `/api/v1/customers/…`, `/api/v1/projects/:key/service/…`, `GET /api/v1/projects/:key/requests`, `GET /projects/:key/issues?customer=1`; the preview header `X-Wilco-Preview: <companyId>[:<personId>]` and `?preview=<companyId>` on file addresses; refusal codes `portal_only`, `portal_only_customers`, `preview_only`, `link_expired`, `cannot_sign_in`, `request_solved`, `team_address`, `customer_elsewhere`, `company_exists`, `mail_not_ready`, `no_kinds`, `not_a_request`, `reply_mentions`.

## Global Constraints

- Branch `feat/customer-service-web` in `../wilco-cs-web`, from `main` after the API plan landed. Owner's words for every builder, reviewer and fixer, verbatim: "Tak, agenci powinni móc robić git commit na gałęziach funkcji." Commit on this branch only, `git add` by explicit path, subject at most 70 characters (`feat(web): …`, `test(e2e): …`, `docs: …`), body paragraphs on one line, no `Co-Authored-By`, no mention of an assistant. Never push, never touch `main`. Never use port 3000 or the database `wilco`.
- Commands, run through the queue (a background run is finished only when `python3 scripts/heavy.py --await <log> 540` prints DONE):
  - one web spec: `python3 scripts/heavy.py --light --log /tmp/cs-web.log -- sh -c 'cd apps/web && pnpm exec ng test --watch=false --include <file>'`
  - one flow file: `python3 scripts/heavy.py --log /tmp/cs-flow.log -- env WILCO_E2E_SLOT=<slot> WILCO_E2E_CHANNEL=chrome pnpm run e2e flows/<file> --project chromium chromium-shared` (`<slot>`: a letter no other job uses; check the ledger's tail and `git worktree list`; 3100 is taken, so never slot `a`)
  - one styleguide category: `python3 scripts/heavy.py --log /tmp/cs-sg.log -- env WILCO_E2E_SLOT=<slot> WILCO_E2E_CHANNEL=chrome pnpm run e2e styleguide/<category>/ --project styleguide`
  - before each commit: `pnpm run format:check`, `node --test scripts/*.test.mjs`, `pnpm --filter @wilco/web run typecheck`, `… run lint`, and `@wilco/e2e` when flows changed. Never a whole suite, never the whole styleguide.
- A new web folder or file family goes into all three maps (`apps/web/src/app/styleguide/covers.json`, `e2e/flows/covers.json`, `docs/guide/covers.json`), or `node --test scripts/*.test.mjs` fails; a new route with a screen has `data: { help: '<guide page>' }`. The API plan's `e2e/flows/covers.json` keys `apps/api/src/service/` and `apps/api/src/mail/` (`[]` there) point at this plan's flows as they are added.
- Every flow makes its own stamped project (`DSP` of the seed is never switched on) and its own stamped company and people, so flows run side by side.
- The owner's decisions the delivery keeps: dashboard option C; the board card option B; a short name per company as the mark; requests named "Request 14" per company and products by the name customers see, never a key, in the portal; no counts or totals anywhere (not on Customer requests, not on Customers); orange only where something is about to happen (a due time in its last quarter: an orange ring and clock with the words in ink; the "Send to Lena P." button, the one orange of the composer); late in the danger tint of the blocked chip; marks in ink, never orange, never a label; no coloured ring on the composer; the portal looks like wilco, calmer, with the app's tokens, parts and two page widths.
- The repo's UI rules (`CLAUDE.md` "UI rules", `docs/design/design-system.md` section 9): one page header, use the width at 1920, no box in a box, motion by transform and opacity only and none under reduced motion, writing fields show focus by the caret only, targets at least 24 × 24 px, nothing scrolls sideways at 390 px, axe WCAG 2.2 AA in light and dark, every visible string `$localize` or `i18n`. Each task with a screen ends with the `ui-check` skill at 1440, 1920 and 390, light and dark, beside the prototype, screenshots in `.superpowers/sdd/customer-service/shots/`, and says what was not checked.
- Invented data only: Harbor Systems (the organisation), Dispatch (DSP), Depot floor (DPF); Anna K., Piotr, Jan S. at `example.com`; Northwind Logistics (Northwind) with Lena P., Marek D., Kasia at `northwind.example`; Oakline Freight (Oakline). Flows stamp their companies and people with `stampNow()` (`Northwind ${run}`, `Lena P. ${run}`), never starting like a seeded person's name.

## Review Focus

1. A draft written as an internal note never moves into Reply mode or back; ⌘↵ / Ctrl+Enter in Reply mode sends nothing; after a send, after "View as customer" and on reload the composer is on Internal note. Pinned in Task 7.
2. A customer who opens a team address (`/`, `/projects/DSP/issues`, an old bookmark) lands on `/support`, not on an error or the team's sign-in; a team member who opens `/support` without a preview sees the portal's sign-in page with its "Team members: sign in with Google" link. Pinned in Task 1.
3. A previewing tab never offers New request, a reply box or a file picker, after navigating inside the portal and after a reload. Pinned in Tasks 3 and 4.
4. A 40-character company name and a 24-character short name at 390 px: the mark stays whole beside the key, the time chip takes its short form, nothing scrolls sideways. Pinned in Task 8.
5. The time's words in the viewer's zone across midnight and a daylight-saving change ("By Mon 09:12", "Due in 40 min", "2 h late"); the orange tone exactly from `soonAt`, the late tone exactly from `at`. Pinned in Task 8.

---

### Task 1: The portal's frame

Prototype: the portal's header on any portal screen, `app.html?s=dash&o=c`.

**Files:**
- Create: `apps/web/src/app/support/support-shell.ts` (the slim header: the organisation's mark and name with "Support", the person's menu with Sign out; the page widths of the app), `apps/web/src/app/support/portal.client.ts`, `apps/web/src/app/support/portal.store.ts`, `apps/web/src/app/support/preview.ts`, specs beside them, `e2e/customers.ts`
- Modify: `apps/web/src/app/app.routes.ts` (`support` with `data: { bare: true }` and its children inline, as settings does, so no router module loading enters the initial bundle), `apps/web/src/app/app.config.ts` (no team session read on a `/support` address), `apps/web/src/app/session/session.store.ts` (a 403 `portal_only` from `/me` takes the tab to `/support`), the styleguide (`styleguide.ts` `CATEGORIES` gains `support`, `styleguide.html` its `@case`, a samples file `styleguide/support-parts.ts`), `e2e/styleguide/support/support.spec.ts`, the three covers maps

**Interfaces:**
- Produces:
  - `PortalClient` with `get/post(path, body, parser)` answering the app's `ApiResult<T>` shape for `/api/v1/portal` + path, the preview header while a preview is on, a 401 taking the tab to `/support/sign-in?next=<here>`; `upload(number, file, messageId?)` for files.
  - `preview.ts`: `readPreview(url): { company: string; person: string | null } | null` from `?preview=&person=` on the first navigation, kept for the tab in `sessionStorage`, cleared by "Back to wilco".
  - `PortalStore` (provided by the shell): `me`, `projects`, `state`, `load()`, `refresh()`; never optimistic; requests as pending tasks so `whenStable()` waits.
  - `e2e/customers.ts`: `addCustomer(request, { company, shortName?, name, email, projects: string[] })` (as Anna, through `/api/v1/customers`), `serviceOn(request, key, targets?)`, `signInCustomer(page, email, name)` (the development sign-in by request, then `/support`).

- [ ] **Step 1: Failing tests:** `portal.store.spec.ts`: a 403 `portal_only_customers` (a team member on `/support` without a preview) sends the tab to `/support/sign-in`, where the "Team members: sign in with Google" link leads back; `portal.client.spec.ts`: the preview header is sent when a preview is set and not otherwise; a 401 navigates to `/support/sign-in?next=…`; `preview.spec.ts`: read, kept, cleared; `app.config.spec.ts`: on `/support` no `/api/v1/me` request; `session.store.spec.ts`: `portal_only` → `/support`; `support-shell.spec.ts`: the header names the organisation, the menu signs out (`POST /api/auth/sign-out`, then `/support/sign-in`), one h1 comes from the page.
- [ ] **Step 2: Run** each spec. Expected: FAIL.
- [ ] **Step 3: Implement**; the header in the `support` styleguide category, light and dark.
- [ ] **Step 4: Run** the specs and the `support` styleguide category. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): The support portal's frame, apart from the team's app`.

### Task 2: Signing in

Prototype: screen 1, `app.html?s=signin&st=form`, `&st=sent`, `&st=link`, `&st=used`, `&st=blocked`.

**Files:**
- Create: `apps/web/src/app/support/sign-in-page.ts` (`/support/sign-in`), `apps/web/src/app/support/link-page.ts` (`/support/sign-in/link`), specs; samples in `support-parts.ts`
- Test: `e2e/flows/support-sign-in.spec.ts`

**Interfaces:**
- Consumes: `GET /portal/hello`, `POST /api/auth/sign-in/magic-link { email, callbackURL: next }`, `POST /portal/sign-in { token, next }`.
- Produces: the five states with the prototype's words: "Sign in" / "Type your work address. We email you a link to sign in. No password." / Email / "Send me a link"; "Check your email" / "If <address> may use <Org>’s support, a link is on its way. It works once, for 15 minutes." and its second paragraph and "Use another address"; the link page "Sign in to <Org>’s support", "As <address>." (from `as`), one "Sign in" button (the session starts only on its click), "Not you, or did not ask for it? Close this page; nothing happens."; `link_expired` → "This link has expired" / "A link works once, for 15 minutes. Send yourself a new one." with the form; `cannot_sign_in` → "This address cannot sign in" / "Ask your contact at <Org> to let you in again."; the footer "Team members: sign in with Google" (to `/sign-in`) and "Runs on wilco". After sign-in, `next` (only a `/support/` path) or `/support`.

- [ ] **Step 1: Failing tests:** page specs for each state, the field's error ("Type an email address." for a blank or malformed one, focus to the field), the busy button, `next` kept through the form and the link; flow: a stamped address sends a link and sees "Check your email" naming it; the link page with a made-up token shows "Sign in" and after the click "This link has expired"; axe light and dark.
- [ ] **Step 2: Run** the specs and the flow. Expected: FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run** them, the `support` styleguide category; `ui-check` against the five addresses.
- [ ] **Step 5: Commit** `feat(web): Customers sign in to the portal with a link`.

### Task 3: The dashboard and View as customer

Prototype: screen 2 option C, `app.html?s=dash&o=c` (three products), `&n=8` (eight, each one row that opens; opened: `shots/2c-dash-8-open-*`); a company of one, screen 5, `app.html?s=one&who=kai`; View as, screen 9, `app.html?s=viewas&from=settings&co=nw`, `&from=issue&req=DSP-231`, `&from=cut&co=nw&cut=1`.

**Files:**
- Create: `apps/web/src/app/support/dashboard-page.ts` (`/support`), `apps/web/src/app/support/request-list.ts`, `apps/web/src/app/support/product-card.ts`, `apps/web/src/app/support/preview-bar.ts`, `apps/web/src/app/support/state-words.ts`, specs; samples
- Test: `e2e/flows/support-portal.spec.ts` (started here, grown in Task 4)

**Interfaces:**
- Consumes: `GET /portal/me`, `/portal/projects`, `/portal/requests`.
- Produces:
  - `stateWords(state: PortalState): string`: "Solved", "Closed", "The team replied", "With the team".
  - The dashboard: requests first with the products beside them (option C); a status filter and a product filter as drawn; each request as "Request 14", its title, its product's name, who raised it, its state, who wrote last and when; a product's information (Markdown, links only), support hours, contact (a phone number is a `tel:` link) and "Ask about <product>" opening New request with it chosen; beyond three products each product is one row that opens; on a phone the hours and phone numbers fold above the list; a company of one reads "Your requests"; "New request" in the page header. No count anywhere.
  - `PreviewBar`: "You are seeing the support of <company> as <person> sees it. Nothing can be sent from here." (+ " Products you cannot see are left out." when `cut`), "Back to wilco" (clears the preview, goes to `/`); while a preview is on, New request and "Ask about" are not drawn.

- [ ] **Step 1: Failing tests:** dashboard spec with 1, 3 and 8 products, an empty company ("No requests yet." and New request), each state word, a 60-character title wrapping; preview spec: the bar's two sentences, no New request; flow: Anna adds a stamped company with DSP, switches Customer Service on, the customer signs in and sees DSP by its public name with no key on the page; Anna opens `/support?preview=<company>` in a new page and sees the bar, no New request, the same list; axe light and dark at 1440 and 390.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run** them and the `support` category; `ui-check` at 1440, 1920 and 390 against the addresses above.
- [ ] **Step 5: Commit** `feat(web): The portal's dashboard, and the team views it as a customer`.

### Task 4: New request and a request's page

Prototype: screen 3, `app.html?s=new&who=lena`, `&who=lena&follow=DSP-224`, the refused state (`s=new`, then Send with nothing filled; `shots/3-new-refused-*`); screen 4, `app.html?s=req&rst=team`, `&rst=replied`, `&rst=solved`, `&rst=closed`, `&rst=you`; the emails' look for the request link `app.html?s=emails`.

**Files:**
- Create: `apps/web/src/app/support/new-request-page.ts` (`/support/new`, `?product=&follows=`), `apps/web/src/app/support/request-page.ts` (`/support/requests/:number`), `apps/web/src/app/support/message-entry.ts`, `apps/web/src/app/support/reply-box.ts`, specs; samples
- Modify: `e2e/flows/support-portal.spec.ts`

**Interfaces:**
- Consumes: `POST /portal/requests`, `GET /portal/requests/:number`, `POST /portal/requests/:number/replies`, `POST /portal/requests/:number/files`, `GET /portal/files/:id` (with `?preview=` in a preview).
- Produces: New request with product, kind (label and one line), title, message (a plain textarea; the text is kept as written and shown with its line breaks), files (sent one by one after the create, each with its own progress and retry); a refused field says why beside it; after sending, the request's page. The request's page: "Request 14", its product's name, its state in words, the conversation oldest first (the customer side's messages and the team's replies with name and face; team replies rendered with the app's Markdown view, links and pictures only), the reply box (text and files) while not solved; a solved or closed request has no box but "Need more help with this? Raise a new request", which opens New request with `follows` and the line naming the earlier request; `request_solved` from a race shows the same. No box and no picker in a preview.

- [ ] **Step 1: Failing tests:** new request spec (each field's refusal, a product with one kind hides the kind choice, `follows` line, files after the create); request page spec (each state, no box when solved, a team reply's picture); flow continues: the customer raises a request with a picture, sees "Request 1"; Piotr replies in the team app (through the API in this task); the customer reloads and sees the reply with Piotr's name and the state "The team replied"; she replies; Anna moves it to Done; the page shows "Solved" and "Raise a new request". In a preview tab: no box after a reload.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run** them, the `support` category; `ui-check` against the addresses above.
- [ ] **Step 5: Commit** `feat(web): Customers raise a request and follow its conversation`.

### Task 5: Organisation › Customers

Prototype: screen 6, `app.html?s=customers`, `s=company`, `s=company&added=lena`, `s=company&menu=p:lena&ask=rm-person`, an address outside the company's domain `s=company&co=nw&add=kasia@mail.example&addname=Kasia%20N.`, the add-company dialog `s=customers&dlg=add-co`.

**Files:**
- Create: `apps/web/src/app/settings/org-customers-section.ts` (`/settings/customers`, a tab beside GitHub), `apps/web/src/app/settings/customer-company-page.ts` (`/settings/customers/:id`), `apps/web/src/app/settings/customers.store.ts`, specs; samples in the `settings` styleguide category
- Modify: `apps/web/src/app/app.routes.ts`, `apps/web/src/app/settings/org-settings-page.ts` (the tab, Owners and Admins only)
- Test: `e2e/flows/customers.spec.ts`

**Interfaces:**
- Consumes: `/api/v1/customers/…`.
- Produces: the lead "Companies that ask for help in the customer portal. Everyone in a company sees its requests, never another company’s. Customers are not people of <Org>: they see only the portal."; "Find a company or a person" (on the loaded list); the companies as a list (name and domain or "A person on their own", a few faces, the projects, the last request; archived last); "Add a company" (name, and an optional email domain: "Tells companies apart, and warns when you add an address from elsewhere."); a company's page with its people ("Signed in Tue 15 Dec" or "Never signed in") and projects, its short name ("Shown on the team's cards; the name when empty"), "View as customer" and Archive in its header; an address outside the domain warns "This address is not at <domain>. Check it is theirs before you add it." and still adds; add a person by name and address, then "Copy the portal address" (`<origin>/support`) and "Email them the portal address"; disable, enable, remove and archive, each removal and the archive asking first and saying what the customer loses (ConfirmDialog); refusals in words (`team_address`: "This address belongs to a team member or an open invitation.", `customer_elsewhere`: "This person is already a customer of another company.", `company_exists`); without mail the page says once "This install cannot send email yet. Its administrator sets SMTP_URL and MAIL_FROM."; `mail.failing` says "Some emails could not be sent." No counts.

- [ ] **Step 1: Failing tests:** store specs (load, add, remove, archive, refusals); page specs: a Member does not see the tab; the confirm sentences; the mail lines; flow: Anna adds a stamped company and person, copies the address, emails it, removes the person after confirming, archives the company; axe.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run** them and the `settings` category; `ui-check`.
- [ ] **Step 5: Commit** `feat(web): Owners and Admins keep customer companies in Organisation settings`.

### Task 6: Project › Settings › Customer Service

Prototype: screen 7, `app.html?s=cs&cs=off`, `&cs=on`, `&cs=nomail`, `&cs=off&ask=switch` (turning on, the three kinds offered), `&cs=on&ask=switch` (turning off), `&cs=on&scrollto=%23h-tgt` (response targets), the dirty save bar `7-cs-dirty` and `7-cs-targets-dirty` in `shots/`, the View as menu `7-cs-as-menu`.

**Files:**
- Create: `apps/web/src/app/settings/service-section.ts` (`projects/:key/settings/service`, with `canDeactivate: [leaveDraft]`), `apps/web/src/app/settings/service.store.ts`, `apps/web/src/app/settings/targets-part.ts`, `apps/web/src/app/settings/kinds-editor.ts`, `apps/web/src/app/ui/format/pace.ts` (shared with Task 9), specs; samples in `settings`
- Modify: `apps/web/src/app/app.routes.ts`, `apps/web/src/app/settings/settings-page.ts` (the nav item "Customer Service")
- Test: `e2e/flows/customer-service-settings.spec.ts`

**Interfaces:**
- Consumes: `GET/PATCH /projects/:key/service`, `POST …/on`, `…/off`, `PUT/DELETE …/companies/:id`, `…/watchers/:userId`; `settings/zone-select.ts`.
- Produces:
  - The switch, disabled with "This install cannot send email yet. Its administrator sets SMTP_URL and MAIL_FROM." when `mailReady` is false; turning on offers the three kinds; turning off asks first and says what customers lose.
  - One save bar (`app-save-bar`) for every field with a draft: the name customers see (placeholder the project's name), information for customers, support hours, contact, link, the kinds (label, one line, issue type; at least one stays), and Response targets: "First reply within" and "Solved within" (a number and hours or days, both optional), "Count": Working hours (days, from, to, time zone; to start Monday to Friday 09:00 to 17:00 in the organisation's zone) or Around the clock; the last line "A change applies to requests that arrive after it."
  - Companies with access (giving is instant; taking asks first), "Who hears about requests" (Admins pick from the project's people; "Notify me about requests" for oneself, with "On. You follow each new request." / "Off. Requests you already follow stay followed."), "View as customer" (a menu of the companies with access, opening `/support?preview=<id>` in a new tab).
  - `paceWords(pace: Pace): string`: "Last 30 days: first reply in 3 h · solved in 2 days · 9 in 10 on time" (the on-time part only with `onTimeInTen`), "Not enough requests yet to show the pace." for null; durations as in Task 8.

- [ ] **Step 1: Failing tests:** store and section specs: the save bar holds every draft and saves in one PATCH, a `version_conflict` keeps the draft and says so, leaving with a draft asks; targets in days shown back as days; the pace words; a Member sees the page read-only with only "Notify me"; flow: an Admin turns it on with the defaults, sets targets, gives a company access, turns on "Notify me", opens View as in a new tab; a Member switches only themself; axe.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run** them and the `settings` category; `ui-check`.
- [ ] **Step 5: Commit** `feat(web): Project Admins run Customer Service from the project's settings`.

### Task 7: The issue page of a request

Prototype: screen 8, `app.html?s=issue&mode=note`, `&mode=noteopen&open=1`, `&mode=reply&open=1`, `&ik=DSP-237` (due soon), `&ik=DSP-234` (late); without targets `8-issue-notg` in `shots/`.

**Files:**
- Create: `apps/web/src/app/issues/request-line.ts` (under the title: "Raised by Lena P., Northwind Logistics, through support", "Request 14 of Northwind Logistics" beside the key, "View as customer", the targets line), specs
- Modify: `apps/web/src/app/issues/comment-composer.ts`, `apps/web/src/app/issues/comment-form.ts`, `apps/web/src/app/issues/comment-entry.ts`, `apps/web/src/app/issues/activity-section.ts` (the customer's message as the first entry), `apps/web/src/app/issues/issue-page.ts` and `issue-header.ts`, `apps/web/src/app/issues/issue.store.ts` (send with `visibility`; one draft per mode in `session/drafts.ts`), `apps/web/src/app/issues/via.ts` (`portal`: "through support"); samples in the `issue` category
- Test: `e2e/flows/request-reply.spec.ts`

**Interfaces:**
- Consumes: `Issue.request`, `Comment.visibility`, `Comment.customer`, `createCommentSchema.visibility`.
- Produces:
  - The composer on a live request has two named modes, Internal note (default) and Reply to customer, each with its own draft, never carried across; in Reply mode its own label, the line "<Names> get it by email: they opened the request or wrote on it. Everyone at <company> sees it in the portal." and the orange button "Send to Lena P." (the one orange there); ⌘↵ sends notes only; no mention picker in Reply mode; after a send, after View as and on reload, back on Internal note. On a request no longer live, no Reply mode.
  - In the timeline a reply carries "The customer sees this"; a customer's comment shows their company and its text as written (no Markdown); the customer's original message is the first entry.
  - The targets line: "First reply due in 40 min · Solve by Wed 23 Dec, 15:20" (the due part orange in its last quarter, danger once late: "First reply 2 h late"), afterwards "Replied in 2 h, target 4 h · Solve by …"; without targets how long the customer has waited ("Waiting 19 h"); nothing once solved. Built from `Issue.request` with Task 8's `requestTimeWords`.

- [ ] **Step 1: Failing tests:** composer spec: the two modes, drafts kept apart, ⌘↵ in Reply mode sends nothing, back to Internal note after send; entry spec: the label, a customer's company, a mention-looking customer text shown as text; request line spec: each targets state, "View as customer" opens the preview with the request's person; flow: Piotr writes a note (the customer's portal shows nothing new), then a reply (the customer's portal shows it; the mail rows are the API plan's to pin); axe on the page in both modes.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run** them, `issue-comments.spec.ts`, the `issue` category; `ui-check` against the addresses above.
- [ ] **Step 5: Commit** `feat(web): The team writes notes by default and replies to a customer on purpose`.

### Task 8: The mark, the time and "From customers"

Prototype: screen 11 option B, `app.html?s=board&tg=1&card=b`, without targets `&tg=0`, filtered `s=board&fc=1`, all three options `&card=all` (B only is built); screen 12, `app.html?s=backlog&bv=epic`, `&bv=one`; screen 10, `app.html?s=issues&fc=1`, `&fc=0`; screen 14, `app.html?s=foryou`.

**Files:**
- Create: `apps/web/src/app/ui/atoms/request-mark.ts`, `apps/web/src/app/ui/atoms/request-time.ts`, `apps/web/src/app/ui/format/request-time.ts`, specs
- Modify: `apps/web/src/app/issues/board-card.ts` (the mark on the key row, the time on the chip line right after "Blocked by"; on a full line the labels give way first, then the stuck chip, then the time takes its short form; the mark and the time never go), `apps/web/src/app/issues/issue-row.ts` and the backlog's row (`backlog-list.ts`; the mark and the time where the row gives labels, after the title, before the labels, which give way to "+N" then nothing; below 640 px after the title's last word, as the epic glyph), `apps/web/src/app/issues/filters.ts` (`Filters.customer: boolean`, `customer=1`, `matches`), `apps/web/src/app/issues/filter-bar.ts` ("From customers" at the end on the issue list, the backlog and the board, shown while the project has Customer Service on, saved in views; "Notify me about requests" beside it while it is pressed), the issue list's row (a request with no time says its state: "Team replied", "Waiting for the team", "Solved", "Closed", from `customer.state`), `apps/web/src/app/for-you/for-you-row.ts` (the mark; the `late` act: "DSP-234, Northwind’s request, is late for its first reply." or "… to be solved.", wilco's mark in place of a face), `session/for-you-words.ts`; samples in `board`, `backlog`, `issue`, `for-you`, and the atoms in `foundations`
- Test: `e2e/flows/customer-marks.spec.ts`

**Interfaces:**
- Consumes: `IssueListItem.customer`, For you's `issue.customer` and `late`, `GET /projects/:key/issues?customer=1`.
- Produces:
  - `requestTimeWords(clock: RequestClock, now: Date, zone: string, locale: string): { text: string; short: string | null; tone: 'plain' | 'soon' | 'late' }`: waiting → "Waiting 2 days" (no short form); reply due → "Reply due in 40 min" / short "Due in 40 min"; solve due → "Solve by 16:00" today, "Solve by Thu 16:00" within six days, "Solve by Wed 23 Dec" later / short "By Thu 16:00"; late → "Reply 2 h late" / "Solve 1 day late", short "2 h late". Durations: under an hour "N min", under 48 hours "N h", else "N days", plain elapsed time. `tone` is `soon` from `soonAt`, `late` from `at`.
  - `RequestMark` (`app-request-mark`, input `mark: string`): ink, never orange, its full name as the accessible name. `RequestTime` (`app-request-time`, inputs `clock`, `short: boolean`): a chip, the soon tone an orange ring and clock with words in ink, the late tone the blocked chip's danger tint. Both in `ui/`, injecting nothing but `NOW`.

- [ ] **Step 1: Failing tests:** `request-time.spec.ts` (format): every branch above, the edges of `soonAt` and `at`, midnight and the October daylight-saving change in `Europe/Warsaw`; atom specs: the tones, the accessible names; card spec: the order on a full line (labels, then stuck, then the short form); row spec: labels to "+N" then none; filters spec: `customer=1` round trip and `matches`; For you row spec: the late sentence; flow: a request shows its mark and "Waiting …" on the board, the backlog and the issue list, "From customers" lists only requests on the list, the backlog and the board, and survives a saved view, a late request's For you entry; at 390 nothing scrolls sideways with a 40-character company name.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run** them, `board.spec.ts`, `backlog.spec.ts`, `filters.spec.ts`, `for-you.spec.ts`, the `board`, `backlog`, `issue`, `for-you` and `foundations` categories one at a time; `ui-check` against the addresses above.
- [ ] **Step 5: Commit** `feat(web): Requests carry their company's mark and their time everywhere`.

### Task 9: Customer requests

Prototype: screen 13, `app.html?s=queue&tg=1`, `&tg=0`, `&tg=few`, a company filtered `13-queue-co` in `shots/`.

**Files:**
- Create: `apps/web/src/app/issues/requests-page.ts` (`projects/:key/requests`), `apps/web/src/app/issues/requests.store.ts`, specs; samples in `issue`
- Modify: `apps/web/src/app/app.routes.ts`, `apps/web/src/app/shell/project-views.ts` (`'requests'`, "Customer requests" under Board, only with `customerService`, no count), its callers
- Test: `e2e/flows/customer-requests.spec.ts`

**Interfaces:**
- Consumes: `GET /projects/:key/requests?company=`, `paceWords` (Task 6), `RequestMark`, `RequestTime` (Task 8), `PUT/DELETE …/service/watchers/:userId`.
- Produces: the page header "Customer requests" with the pace line as its context; the filter line with the company filter and "Notify me about requests"; "Waiting for the team" in the API's order and "The team replied" newest first, each row the key, title, company mark, who raised it, who has it, the time; empty groups say "Nothing waits for the team." (or "Nothing from <company> waits for the team.") and their own line for the other group; solved requests are not here; with Customer Service off the page is the not-found state.

- [ ] **Step 1: Failing tests:** store and page specs (both groups, the empty sentences, the company filter in the URL, the pace line, no count anywhere); project views spec (the row only with `customerService`); flow: three requests in the order late, due soon, longest waiting; replying moves one to "The team replied"; "Notify me" toggles; axe.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run** them and the `issue` and `layout-and-shell` categories; `ui-check`.
- [ ] **Step 5: Commit** `feat(web): The Customer requests queue a team opens in the morning`.

### Task 10: The guide

**Files:**
- Create: `docs/guide/admin/run-customer-service.md` (companies and people, the project's switch, targets, who hears, View as customer), `docs/guide/issues/answer-a-customer.md` (note or reply, the mark and the time, the queue)
- Modify: `docs/guide/covers.json`, `docs/guide/start/words-wilco-uses.md` (request, reply, internal note, portal), `CHANGELOG.md`, the routes' `data.help` added in Tasks 3 to 9

- [ ] **Step 1:** Write the two pages in the guide's voice (short, plain sentences; invented names only); map them in `docs/guide/covers.json`.
- [ ] **Step 2: Run** `pnpm run format:check`, `node --test scripts/*.test.mjs`, `node scripts/docs-drift.mjs`, and `help.e2e-spec.ts` (API e2e, see the API plan's command). Expected: PASS.
- [ ] **Step 3: Commit** `docs: Customer Service in the guide`.

## Order and lanes

Task 1 first. Then 2 → 3 → 4 (the portal), 5 → 6 (settings), 7, 8 → 9 (the team's side); Task 10 last. Tasks 2 to 4 and 5 to 9 touch different folders and could run in two lanes after Task 1 when the owner opens a second lane; on a working day, one lane in this order. Each task is one review and one fix at most.

## Calls made in the plan

- No separate product page in the portal: beyond three products each product is a row that opens on the dashboard (the prototype's option C with eight); screen 5 is the dashboard of a company with one product.
- The preview is kept for the tab in `sessionStorage` from the first `?preview=` address, and cleared by "Back to wilco", so links inside the portal need no extra parameters and a reload stays in preview.
- The portal never reads the team session: the app's initializer skips `/me` on `/support`, and the portal has its own client whose 401 goes to `/support/sign-in`.
- A customer's text is plain text everywhere (the portal's fields are textareas, the team page shows it unformatted); the team's replies render with the app's Markdown view in the portal.
- New-request files are uploaded one by one after the request is created, each with its own retry, rather than held before it exists.
- Empty states and refusal sentences the prototype does not draw are short and plain, chosen here: "No requests yet.", "Type an email address.", "This address belongs to a team member or an open invitation.", "This person is already a customer of another company."
- "Notify me about requests" sits beside "From customers" while it is pressed, as the prototype's filter line draws it; the pill shows only while the project has Customer Service on.
- The late entry for the solve target reads "DSP-234, Northwind’s request, is late to be solved."; the prototype draws only the first reply's.
- Durations in words: under an hour minutes, under 48 hours hours, else days, plain elapsed time; the pace line shows its medians in the same words.
