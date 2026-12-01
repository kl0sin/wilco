# wilco code, environments and releases: design (2026-12-02)

**Inputs.** The research `/path/to/wilco/.superpowers/sdd/code-and-releases/research.md` (sections 2, 3, 5); the prototype `/path/to/wilco/.superpowers/prototypes/code-releases/` round 2, which the owner approved on 2026-12-01 (`notes.md` "Round 2", `_src/r2.js`, `_src/own2.css`, and `_src/app.js` for the parts round 2 keeps: the pull request row, the branch folds, Settings). Round 2 at take A is the visual reference; round 1 is never one. The contracts are `packages/contracts/src/code.ts`; where this text and the contract differ, the contract wins and the difference is reported. Plan: `docs/superpowers/plans/2026-12-02-wilco-code-and-releases.md`.

## Intent

A person on an issue sees the code that names it (pull requests, branches, commits) and where that code is now (which environment, since when, who took it there), without leaving wilco. A team cuts a release in wilco from what reached staging, writes one line on what it brings, and copies its notes. wilco only reads GitHub; it never writes to it, and reaching an environment never changes an issue's status.

## The owner's decisions

From 2026-12-01 (his words translated):

1. **The two counts stay.** "Pull requests 2 · Commits 7" in the head of the issue's Code section. Written into `docs/design/design-system.md` principle 5 as the second known exception (sentence below).
2. **Where the issue is: take A.** An "Environment" row in the issue's Details, "staging · since yesterday", with the one shared hover card.
3. **"Copy branch name" uses a branch prefix set per project**, in Settings › Code and environments, default `feature/`: `feature/dsp-224-keep-the-map-tiles`.
4. **"Cut release" is in the accent colour**, as "New issue" is.

Earlier answers: entering an environment changes no status, it only marks. Branches in teams that use it look like `feature/tkt-1234…` and `hotfix/tkt-1234-something`, so matching is universal: the key anywhere in a branch name, in any case, after any prefix. Each environment is bound to a branch or a pattern. Releases are cut in wilco ("Cut release"); their issues fill automatically from what reached the environment since the previous release; the team writes a description that "Draft from the issues" fills from the titles grouped as New and Fixes, editable, with "Copy as Markdown". The Releases list is rows, not a table. The Environments page is folded into the Releases page ("Next release", then "On dev", then every release). The board card gets nothing new; its stuck line becomes "7 days here", the rest in its tip. Settings › Code and environments as the prototype draws it.

## What the person sees (the exact words come from round 2)

### The issue page

- **Header.** "Copy branch name" beside "Copy line for assistant", a quiet button with the branch glyph. It copies `codeIssue.branchName` and confirms with the app's toast: "Copied the branch name feature/dsp-224-keep-the-map-tiles" (the name in mono). Shown on every issue of a delivery project, also while no repository is connected. Both copy buttons confirm by toast, so nothing in the row moves (round 1's "Copy confirmation"); `ui/atoms/copy-button.ts`'s inline "✓ Copied" is not used here.
- **Details, the Environment row** (take A), right after Sprint, then the "Release" row (delivery 4): "Environment" then "staging · since yesterday", the environment's name in full ink and "since …" in the quiet ink, the whole value one dotted-underline button opening the hover card. With no arrival: "None yet" in the quiet ink, no card. A project with no environments draws no row.
- **The hover card**, one component, opened on hover or focus (a tap at 390), the same on the Details row, Releases' rows and the release's rows: the head "On staging since yesterday 09:40" (or "Not on any environment yet"); one row per environment in order: its name, its branch in mono, at the right when it arrived, or "next" for the one after the furthest reached ("next, with 2.4" when the issue's release is open and this is the last environment), or "not yet"; under each reached row "#128 · 9f2c1e0 · merged by Jan S." for the first environment and "promoted by Maja W." for the others (pull request part only when there is one); last, one line per open pull request: "#133 open, not merged, waiting for Tom R." (", waiting for …" only with requested reviewers).
- **The Code section**, between Linked issues and Activity, deferred as the epic section is, absent on deleted issues and when `connected` is false.
  - With code: one card whose head is one line and the toggle (a real button in the heading, `aria-expanded`): chevron, "Code", "Pull requests 2 · Commits 7" (a part only when non-zero), and at the right the newest pull request's state, "#133 opened 2 h ago" or "#128 merged 2 h ago" (nothing without a pull request). It starts folded on every issue. Unfolded, under a hairline: "Pull requests" (state glyph, "#133 Keep the pad centred after rotation" linking out, head → base in mono, "opened 2 h ago · waiting for Tom R.'s review" or "merged Tue 14:02 by Jan S.", the link-out button "Open #133 on GitHub"); then "Commits" with "Show all commits" (which becomes "Fold all commits" once every fold is open) on its row; branches grouped by repository, each fold "feature/dsp-221-pad-rotation" with "open in #133", "merged in #128, branch deleted" or "no pull request", then " · last commit Tue 14:02"; an open fold lists short SHA (7), first line, author name and time; then "Direct commits" "pushed to main in dispatch-web". The fold opens at once; the chevron turns; the body fades (opacity only); nothing animates height.
  - Empty: one line in the same card: "Code", "No code yet.", and "Copy branch name" at its right (no chevron).
- **What v1 leaves out of round 2's issue page**: the code's lines in Activity ("It reached staging with 9f2c1e0", "Jan S. merged #128 into main"), checks in words, and review faces (a person on GitHub is not a wilco person; names only). They need new `issue_event` kinds or new GitHub events and are follow-ups. Round 2's Details "Release" row ships in delivery 4: "Release" then "2.4 · open" (the name links to the release page) or "None yet".

### The board

Nothing new on the card. The stuck chip always reads the short form "7 days here" (`=1` "1 day here"); the whole form "7 days here, usually under a day" is deleted from `issues/board-card.html` with the width check that chose between them. The tip and the accessible name keep "7 days in Review. Usually under a day." The card's environment tip (round 2's second take) is not built.

### Releases (project sidebar row "Releases", after Board)

The row shows for a delivery project with at least two environments. The page head "Releases", lead "What ships next, then every release".

- **"Next release"**, heading row with "Cut release" (the app's primary button, the accent) at its right while nothing is open and something waits; once cut the heading reads "Next release 2.4 · open", "2.4" linking to its page, no button. Card sub-head "On staging, not on production" (the two names are `cutFrom` and `shipsTo`), rows: status glyph, key, title (link), and at the right the arrival time as a dotted word that opens the hover card. Empty: "Nothing waits. Production has all of staging."
- **"On dev"** (one section per environment before `cutFrom`, nearest first, titled "On {name}"), sub-head "Not on staging yet", same rows; empty "Nothing waits. Staging has all of dev."
- **"Every release"**, one row per release, newest first, no counts: its name large (a link), the description's first line as the main words ("No description yet" in the third ink when none), under it "Open · cut yesterday 16:00" (the orange dot before "Open") or "Shipped · Mon 16:10".
- Not tied to the sprint: a promote takes all of staging, whatever sprint the work was planned in.
- "Cut release" cuts at once, opens the new release's page and toasts "Cut 2.4 from release/staging".

### The release page (`/projects/:key/releases/:name`)

The issue's reading layout. Key line "Release of Dispatch", the name as the title. Header row: the state ("Open, ships to production" with the orange dot, or "Shipped Mon 16:10"), "Copy as Markdown", "Compare 2.3.1…2.4" (link out; absent without a previous release). Details: Environment (the last one's name), Cut, Cut by, From (previous name and short SHA), To (short SHA "on release/staging"). Main column:

- **Description**, in the issue's description look, "Edit" at the right of its heading. Empty: "No description yet." and "Draft from the issues", which opens the app's description editor (toolbar, Cancel, "Save ⌘↵") filled with the draft: an empty first line hinted "One line on what it brings", then "New" and "Fixes" as headings with "Title (DSP-230)" items. "Edit" on an empty description opens the editor with only the hinted line. Save toasts "Saved the description of 2.4". "Copy as Markdown" copies `## Dispatch 2.4` then the description, or the draft when none is written, and toasts "Copied 2.4 as Markdown".
- **Warnings**, heading "Before it ships" (open) or "Still to settle" (shipped): "Done, but its pull request is still open" (row: "#135 waits for Maja W."), "On production, but not Done" (row: the status name). Absent when empty.
- **Issues**, one card, sub-heads "New" and "Fixes", rows with status, key, title and "on staging" (the furthest environment, dotted, the hover card).

### Settings › Code and environments (`/projects/:key/settings/code`)

A tab between Fields and Deleted issues, in the existing section look with the aside "What this changes".

- **GitHub, not connected**: lead "Connect once, then pull requests, branches and commits that name a Dispatch key show on the issue."; the two steps "Create wilco's app on GitHub." and "Install it on the repositories Dispatch uses." with round 1's sentences; one field "GitHub organisation" hinted "dispatch-team · empty for your own account" (call 1); the button "Create the GitHub App" (organisation Owner or Admin; others read "An organisation admin connects GitHub." in its place); the line "GitHub must reach this install over HTTPS, at wilco.dispatch.test." (the host from `WILCO_BASE_URL`). State `created`: the steps stay, the button becomes "Install it on GitHub" (`app.installUrl`).
- **Connected**: lead "Pull requests, branches and commits that name a Dispatch key show on the issue."; "Connected as the app wilco-dispatch on dispatch-team", "Since Thu 12 Nov · last heard from GitHub 2 min ago", "Manage on GitHub"; "Repositories for Dispatch", one tick per repository with its small words ("Branches, pull requests and the environments' branches", "Branches and pull requests", "Installed, not used by Dispatch"); ticking saves at once.
- **Branch prefix** (new, decision 3), under Repositories: "Branch prefix" field in mono, default `feature/`, saved on blur or Enter with the app's saved mark; refusals say "A prefix is empty or ends in /, with letters, digits, . _ - only."
- **Environments**: lead "In the order code moves. An issue reaches an environment when a commit that names it lands on the environment's branch."; not connected: "Environments read their branches from GitHub; connect it first." and the rows dimmed; rows: name, repository · branch · address; reorder arrows and More (Edit, Remove), as the statuses list does; "Add an environment" under the card with Name ("as people say it"), Repository, "Branch or pattern" (`release/*`), Address (optional), Add.
- **Aside**: "Code and environments apply to Dispatch only. wilco reads branch names, commit messages and pull requests that name a Dispatch key; it never writes to GitHub." "Everyone in Dispatch reads these commit messages, also people who cannot open the repository on GitHub." "“Copy branch name” on an issue gives the key and the title's first words: feature/dsp-221-signature-pad-draws-off-centre" (with the project's prefix).

Ideas projects get none of this: no tab, no Code section, no Releases row; their reads answer 404.

## What is stored

Migration `0024_code` (delivery 1): `code_connection` (one per organisation: GitHub base URL and API URL, app id, slug, client id, account login, the private key and webhook secret sealed, created_at, last_heard_at); `code_installation` (GitHub's installation id, connection, account, suspended_at); `code_repository` (GitHub id, installation, full name, default branch); `project_repository` (project, repository: "used"); `project.code_branch_prefix` (text, default `feature/`); `code_branch` (repository, name, head SHA, deleted_at, forced_at); `code_commit` (repository, SHA, first line, author login and name, time, URL; unique per repository); `code_branch_commit` (branch, commit, first seen); `code_pull_request` (repository, number, title, state, draft, head and base branch, head SHA, merge commit SHA only once merged, author, merged by, requested reviewers as JSON, opened, merged, closed, URL); `code_issue_link` (issue, exactly one of branch, commit or pull request, where the key was found: branch name, commit message, title, body or head branch; first seen); `code_delivery` (GitHub's delivery id, event, received at: a redelivery is answered 200 and ignored).

Migration `0025_environments` (delivery 3): `code_environment` (project, name, position, repository, branch pattern, URL, head SHA, last arrival); `issue_environment` (issue, environment, reached_at as the earliest seen, SHA, how, pull request, by login and name; primary key issue and environment); `code_release` (project, name unique per project, cut from and ships to environments, from SHA, to SHA, cut_at, cut_by, shipped_at, description, version; at most one open release per project, a partial unique index); `code_release_issue` (release, issue, how added: at the cut or after it).

Grants follow 0001's pattern: the app role writes named columns only. Nothing goes into `issue_event`; no new history kind.

## What GitHub sends, and how a key is matched

Events: `push`, `pull_request` (opened, edited, synchronize, closed with merged, reopened, ready_for_review, converted_to_draft, review_requested, review_request_removed), `installation` and `installation_repositories`. Everything else is answered 200 and dropped.

The webhook route `POST /api/v1/code/github/webhook` is mounted on Express before Nest's body parser, as `/mcp` is in `apps/api/src/app.ts`, reading the raw body (limit 26 MB). Order: signature, delivery id, payload parse (zod, `apps/api` side, unknown keys allowed), work in one transaction, 200. The work is done in the request (bounded: 2048 commits a push); a queue comes when it measurably nears GitHub's 10 seconds.

The key: `issueKeysIn` in `code.ts`, unanchored, case-insensitive, not after a letter or digit, any prefix (`feature/`, `hotfix/`, `Fixes dsp-221.`). Then only keys whose project exists, uses the repository the event came from, and whose issue number exists. So `UTF-8` links nothing, and a repository ticked for Dispatch never writes onto a private project's issue. Sources: branch name; commit message (whole message scanned, only the first line stored); pull request title, body and head branch. A key only in a body links like the others (no status ever changes).

## Reached an environment

On a `push` whose ref matches an environment's branch pattern in its repository (`*` stands for any characters but `/`): for every commit in the payload, and `after`, an issue has reached the environment when (in this order, the first found is `how`):

1. the SHA is a merged pull request's `merge_commit_sha` (squash, rebase, merge) → that pull request's issues (`merge_commit`);
2. the SHA is a commit of a branch linked to the issue (merge commit, fast-forward) → `branch_commit`;
3. the message names the issue's key → `key_in_message`;
4. the message names a pull request of the same repository, "(#128)" or "Merge pull request #128" → its issues (`pull_request_in_message`); 3 and 4 survive squash and cherry-pick promotion.

`reached_at` is the push's `repository.pushed_at` (the received time without it) and only ever moves earlier (`least`), so out-of-order deliveries settle. `by`: the pull request's merger on the first environment, the pusher on the others. A forced push marks the branch, deletes nothing. The environment's head SHA and last arrival are kept for the cut. Nothing reached before the repository was connected is known (no backfill).

## Cutting and filling a release

"Cut release" (`POST /projects/:key/releases`, project Member or Admin) takes `cutFrom` (the second-to-last environment) at its head SHA, names it (the newest name's second number raised, the rest dropped: 2.3.1 → 2.4; first release 1.0; an explicit `name` wins), and fills it with every issue that is on `cutFrom`, not on `shipsTo`, in no release, and not an epic. Refused (409) while a release is open or when nothing waits.

While it is open, an issue that reaches `cutFrom` and is in no release joins it, and `to` moves to `cutFrom`'s new head: promotion is wholesale, so what is on staging when production is promoted ships with it, and "Next release" always equals the open release.

It ships when a push to `shipsTo` carries `to` among its commits or as `after`, or when every issue of it is on `shipsTo` (the squash and cherry-pick fallback); `shipped_at` is that push's time. Its range is `from` (the previous release's `to`) to `to`; on a pattern environment the range is that of the branch the push came from.

The draft (`GET …/draft`): an empty first line, `### New` and `### Fixes` with `- Title (KEY)`, a section only when it has issues; type icon `bug` is Fixes, every other non-epic type New. The description is Markdown, saved whole with the release's version.

## The counts exception (principle 5)

The sentence delivery 2 writes after the existing exception: "The second known exception, decided by the owner on 2026-12-01: the issue's Code section head shows "Pull requests N" and "Commits N", bounded by that one issue, equal to the rows it lists; never on cards, lists, boards, the Releases page or anywhere else, and never summed."

## Privacy

- Every read goes through `readableProject` and the issue's own rules: a person sees an issue's code, environments and release only if they can read the issue; Releases and a release only if they read the project. A deleted issue's code is read by nobody; deleted issues never appear in a release's rows or Next release.
- Commit messages, branch names and pull request titles are visible to every reader of the project, also people who cannot open the repository on GitHub. Settings says so in the aside.
- A key in a commit links only into projects that use that repository; a commit first line naming another project's key is plain text, never a link, and the web never turns keys in commit lines into links.
- GitHub people are names and logins only, never matched to wilco people, never emailed.
- MCP `get_issue` answers the same code as the page, through the token's project scope.

## Security

- The webhook: `X-Hub-Signature-256`, HMAC-SHA256 of the raw body with the connection's webhook secret, compared with `crypto.timingSafeEqual` on equal-length buffers; missing or wrong is 401, logged without the body, no audit row (an unauthenticated caller must not grow the table). Installations are recorded by the setup return (`setup_action=install`) and by an `installation` `created` event of the connection's App (the signature proves the App's secret, and a private App installs only on its owner); any other delivery for an installation wilco has not recorded is 202 and dropped.
- The App's private key, webhook secret and client secret are sealed with AES-256-GCM under a key derived by HKDF-SHA256 from `BETTER_AUTH_SECRET` (label "wilco code secrets"), each with its own random IV; they are never sent to the web or MCP (`codeConnectionSchema` is strict and has no field for them), never logged. Rotating `BETTER_AUTH_SECRET` means connecting again (known limit).
- Connecting: `GET /api/v1/code/github/connect` (organisation Owner or Admin, session only) answers a small HTML page with its own CSP (`form-action` the GitHub base URL, a nonce for the one script that submits the form) because the app's `form-action 'self'` forbids posting to github.com; the manifest's `redirect_url` and `setup_url` point back with a one-use `state` (random, 10 minutes, bound to the person); the conversion and the installation's repository list are the only outbound calls (installation token from a JWT signed RS256 with the sealed key).
- Every route is behind the session guard or a token with the project in scope, through the access rules; settings commands need project Admin, a cut and a description save project Member or Admin; refusals are audited as other commands are.
- Audit (`audit_log`, ids only): `code_connected`, `code_installation_added`, `code_installation_removed`, `code_repositories_changed`, `code_settings_changed`, `environment_added`, `environment_changed`, `environment_removed`, `environments_reordered`, `code_release_cut`.

## Calls made while writing

1. **"GitHub organisation" field.** GitHub: "If you set your GitHub App registration to private, it can only be installed on the account that owns the app", so the manifest must be posted to the organisation's URL; one optional field beside "Create the GitHub App" (not drawn in round 2; shown to the owner as built).
2. **Repositories are ticked per project**, and only ticked repositories link keys of that project.
3. **At most one open release**; late arrivals join it (above).
4. **No checks and no review faces in v1**; "waiting for X" comes from requested reviewers in the `pull_request` payload.
5. **The Releases row needs two environments**; with fewer the Releases page says "Releases need two environments: where a cut is taken and where it ships. Set them in Settings." (one line, the app's `showing` look).
6. **Commits shown**: the newest 500 per issue; the counts equal the rows.
7. **Environments a release points at.** A release keeps its two environments by id and shows their current names; removing an environment any release points at is refused (409, "A release uses it."); renaming, a branch change and reordering are allowed and act from the next push and the next cut.
8. **An environment's repository** must be one the project uses; unticking a repository an environment uses is refused (409, "An environment reads it.").
9. **No arrivals before an environment exists.** An environment added later starts empty: arrivals come only from pushes heard after it is added (the issue's code links are kept, its pushes to that branch are not replayed). Settings' lead says to add environments right after connecting.

## Known limits (v1)

No backfill when a repository is connected later; no automatic status change; GitHub.com only (GitLab and Bitbucket not; GitHub Enterprise Server later: the connection keeps its base and API URLs); no attachments (a separate feature); no checks, review faces or Activity lines for code; no arrivals for pushes heard before an environment was added; no redelivery of missed webhooks (GitHub keeps them three days for a manual redelivery); the installation must be reachable by GitHub over HTTPS for webhooks; commit messages are visible to the project's readers; one organisation connects one GitHub App; rotating `BETTER_AUTH_SECRET` asks for a new connection; no realtime (a page re-reads on return to its tab).
