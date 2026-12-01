# wilco code, environments and releases: implementation plan (2026-12-02)

**Design:** `docs/superpowers/specs/2026-12-02-wilco-code-and-releases-design.md`, cited by its headings. **Contracts:** `packages/contracts/src/code.ts` with `code.spec.ts`, on `feat/code-base`; both lanes build against them and change them only by a note to the controller (a change both lanes then take by rebase). **Reference:** round 2 of `/path/to/wilco/.superpowers/prototypes/code-releases/` at take A (`http://127.0.0.1:4400/code-releases/`), light and dark, 1440 and 390.

**Branches.** Every delivery is cut from `main` after `feat/code-base` merges (the contracts and these two documents), in its own worktree with its own e2e slot. One build, one review against the merge bar below, one fix pass, the delivery's flow files once more, one full CI alone (`WILCO_E2E_CHANNEL=chrome pnpm run ci`), fast-forward into `main`. A finding outside the bar is a follow-up, not a hold.

**Global constraints:** the wave-a `constraints.md`, `implementer-protocol.md` and `reviewer-protocol.md` (Node 24 through nvm; specs first, the failing run kept; prettier on changed files; prose never hard-wrapped; invented data only: Dispatch DSP, Anna K., Jan S., Tom R., Maja W., the GitHub organisation dispatch-team with dispatch-web and dispatch-api); tokens only, light and dark, 390 px, reduced motion, axe with no rule off, budgets, `$localize`/`i18n` for every string, the two breakpoints; `apps/api/src/issues/write-path.spec.ts` unchanged; no new `issue_event` kind or column.

**Commands.** Contracts: `pnpm --filter @wilco/contracts exec vitest run src/code.spec.ts`. API unit: `pnpm --filter @wilco/api exec vitest run src/code`. API e2e: `pnpm --filter @wilco/api run test:e2e -- code` (one worktree at a time, `wilco_test` on 127.0.0.1). Web unit: `pnpm --filter @wilco/web exec ng test --watch=false --include='src/app/code/**/*.spec.ts'`. A flow: `WILCO_E2E_SLOT=b scripts/e2e.sh flows/code.spec.ts`. Styleguide: `WILCO_E2E_SLOT=b pnpm --filter @wilco/e2e exec playwright test --project styleguide`.

## How GitHub is simulated

No test talks to GitHub.

- **Webhooks**: `apps/api/test/support/github.ts` (delivery 1) builds `push`, `pull_request`, `installation` and `installation_repositories` payloads from small arguments (repository, ref, commits with SHA, message, timestamp; pull request number, state, head, base, merge SHA) and posts them with `X-GitHub-Event`, a fresh `X-GitHub-Delivery` and `X-Hub-Signature-256` signed with the seeded secret. `e2e/github.ts` (delivery 1 too, so both web deliveries find it on `main`) is the same builder for flows, posting to the stack's API.
- **A connection in tests**: `POST /api/v1/dev/code/connection` (delivery 1), mounted only where `config.devSignIn` is true (never in production, the same gate as dev sign-in), seeds one connection, installation and repositories with a given webhook secret, sealed as the real path seals them; specs and flows call it, then tick repositories through the real route.
- **The manifest flow**: API e2e only, against a `node:http` stub of GitHub's three calls (manifest conversion, installation token, installation repositories) whose URL comes from `GITHUB_API_URL` (default `https://api.github.com`) and `GITHUB_URL` (default `https://github.com`), read only when a connection is created and then kept on it.
- **Web unit specs**: `fakeServer` fixtures typed by the contracts (`code/testing.ts`, delivery 2), never the API's code.

## Lanes and order

Two lanes run side by side: **API** (delivery 1, then 3) and **WEB** (delivery 2, then 4). Merge order 1, 2, 3, 4. A web delivery builds and reviews against `fakeServer` while its API delivery is still in build; its flow file runs only after it rebases onto the merged API delivery (2 onto 1, 4 onto 3). Each lane assumes of the other only the contracts and the routes written in them, never its code. Migrations: `0024_code` (1), `0025_environments` (3).

## Delivery 1: code linked to issues, the API (lane API)

After it: a connected GitHub App's pushes and pull requests link to issues by key; `GET /issues/:key/code`, the project's code settings and `get_issue`'s code lines answer. Nothing visible in the web yet.

Tasks (specs first in each):
1. Migration `apps/api/src/db/migrations/0024_code.ts` and its entry in `index.ts`; `db.types.ts`. Tables as the design's "What is stored"; grants by named columns; `grants.e2e-spec.ts` extended.
2. Config: `GITHUB_URL`, `GITHUB_API_URL` (optional, defaults) in `apps/api/src/config/config.ts` with their specs.
3. `apps/api/src/code/seal.ts`: AES-256-GCM seal and open with the HKDF key; spec: round trip, a changed byte refuses, two seals of one value differ.
4. `apps/api/src/code/signature.ts`: HMAC check on the raw body, `timingSafeEqual`, length first; spec with GitHub's documented example.
5. `apps/api/src/code/github-payloads.ts`: zod schemas of the parts read from the four events (not strict: GitHub adds fields).
6. `apps/api/src/code/link-keys.ts`: `issueKeysIn` from contracts, then one query keeping keys whose project uses the repository and whose issue exists; spec with `UTF-8`, a private project's key from an unticked repository, a deleted issue, `TKT-1234` after `hotfix/`.
7. `apps/api/src/code/webhook.ts`: the Express handler mounted in `app.ts` before Nest (raw body, 26 MB), delivery id once, the transaction that upserts branches, commits, pull requests and links; `last_heard_at`.
8. `apps/api/src/code/connect.controller.ts` and `github-client.ts`: the connect page with its own CSP, the manifest's return, the installation's setup return, the dev seed route; outbound calls through `fetch` with a 10 s timeout.
9. `apps/api/src/code/code.service.ts` and `code.controller.ts`: `GET /issues/:key/code` (`codeIssueSchema`, branch name from `branchName` with the project's prefix, counts equal to rows, at most 500 commits); `GET /projects/:key/code`, `PATCH /projects/:key/code`, `PUT /projects/:key/code/repositories` (versioned like the other settings commands). Until 0025 `GET /projects/:key/code` answers `environments: []`.
10. MCP: `get_issue`'s text gains code lines ("Code: #133 open feature/dsp-221-pad-rotation → main, waiting for Tom R.; #128 merged 2026-12-01"; "Branch name: feature/dsp-221-…"), its structured output gains `code: codeIssueSchema` (optional) in `packages/contracts/src/mcp.ts`.
11. Audit: the new actions in `AuditDetails` and `audit-log.e2e-spec.ts`.
12. `apps/api/test/code.e2e-spec.ts` (webhook: bad signature 401, redelivery ignored, push and pull request link, forced push marks; reads; settings) and `apps/api/test/code-leaks.e2e-spec.ts` (a Viewer of another project, a private project's key from a repository ticked only for Dispatch, a deleted issue, a token without the project, the connection read carries no secret).

Files owned: `apps/api/src/code/**`, `0024_code.ts`, `apps/api/test/code*.e2e-spec.ts`, `apps/api/test/support/github.ts`, `e2e/github.ts`, the `/mcp`-adjacent mount in `app.ts`, `mcp.ts`'s `getIssueOutput`, `tools.ts`'s `get_issue` text. No flow file (nothing visible). Merge bar: the signature is checked before anything is read or written, in constant time; no secret leaves the API; a key never links through a repository its project does not use; every read through the access rules; the leak cases pass; counts equal rows.

## Delivery 2: the Code section and Settings › Code (lane WEB)

After it: the issue page's Code section, "Copy branch name" in the header and the empty line, Settings › Code and environments' GitHub part and branch prefix, the board's short stuck line, principle 5's exception.

Tasks:
1. `apps/web/src/app/code/code.store.ts` (reads `codeIssueSchema` and `codeProjectSchema`), `code/testing.ts` (fakeServer fixtures: DSP-221 with two pull requests and seven commits, DSP-224 with none, a project not connected).
2. `code/code-section.ts` (+ `.html`, `.css`): the folded head with the counts and the newest words, the fold, pull request rows, branch folds, "Show all commits"/"Fold all commits", Direct commits, the empty line; placed in `issues/issue-work.html` between Linked issues and Activity with `@defer` as the epic section is.
3. `issues/issue-header.ts`: "Copy branch name" (reads the store's `branchName`, fetching on first click when the section has not loaded) and both copy buttons confirming by the app's toast.
4. `settings/code-section.ts` (+ `.html`): the GitHub part in its three states, "GitHub organisation" field, the repositories' ticks, the branch prefix field, the aside; the tab in `settings/settings-nav.ts`'s items and the `code` child route in `app.routes.ts`. Environments' part comes in delivery 4.
5. `issues/board-card.html` and `.css`: only "N days here"; the width check that chose the long form removed; `board-card.spec.ts` updated with the reason.
6. `docs/design/design-system.md` principle 5: the sentence from the design's "The counts exception".
7. Styleguide entries for the Code section folded, open and empty; flow `e2e/flows/code.spec.ts` (seed through the dev route, post a signed push and pull request, see the head's counts and words, unfold, copy the branch name and read the toast, settings tick and prefix change seen in the copied name; 390; axe).

Files owned: `apps/web/src/app/code/**`, `settings/code-section.*`, the lines named above in `issue-work.html`, `issue-header.ts`, `settings-nav.ts`, `app.routes.ts`, `board-card.*`, `design-system.md`, `e2e/flows/code.spec.ts`. Assumes of lane API: `codeIssueSchema`, `codeProjectSchema`, `codeSettingsPatchSchema`, `codeRepositoriesPutSchema` and their routes; `/api/v1/code/github/connect` as a plain link. Merge bar: matches round 2 at take A by screenshot in both themes and at 390; the head is one button with `aria-expanded`; nothing animates height; the counts appear nowhere else; no key in a commit line becomes a link; every string through i18n.

## Delivery 3: environments and releases, the API (lane API)

After it: environments in settings, arrivals on push, the issue's environments, Releases with Next release and On dev, the cut, the description and the draft, shipped detection.

Tasks:
1. Migration `0025_environments.ts`; grants; `db.types.ts`.
2. `apps/api/src/code/environments.service.ts`: `POST`, `PATCH`, `DELETE /projects/:key/environments[/:id]`, `PUT /projects/:key/environments/order` (`reorderSchema`), versioned, audited; the pattern matcher (`*` not crossing `/`) with its spec.
3. `apps/api/src/code/arrivals.ts`: on a push to an environment's branch, the four anchors in the design's order, `least(reached_at)`, `by`; the open release's growth and its `to`; shipped detection; specs for merge, squash, rebase, fast-forward, cherry-pick with "(#128)", out-of-order deliveries, a forced push.
4. `GET /issues/:key/environments` (`codeIssueEnvironmentsSchema`).
5. `apps/api/src/code/releases.service.ts` and `releases.controller.ts`: `GET /projects/:key/releases`, `POST /projects/:key/releases` (name rule, the 409s), `GET` and `PATCH /projects/:key/releases/:name`, `GET …/draft`; warnings; first line; compare URL. Nothing touches `POST /issues/:key/release`.
6. MCP `get_issue`'s text gains "On staging since 2026-12-02 09:40 (release 2.4, open)".
7. `apps/api/test/environments.e2e-spec.ts`, `releases.e2e-spec.ts`, `releases-leaks.e2e-spec.ts` (a reader of another project, a deleted issue in a release, a private project's issue never in Next release of another, a Viewer cannot cut or write).

No flow file (delivery 4's flow drives it). Files owned: `0025_environments.ts`, `apps/api/src/code/{environments,arrivals,releases}*`, the controllers' new routes, the three e2e files. Merge bar: an arrival is idempotent and only moves earlier; a cut takes exactly what the design says; shipped is detected for merge and squash promotion; the For you release route and schema untouched; leak cases pass.

## Delivery 4: Environment row, Releases pages, Settings environments (lane WEB)

After it: the Details "Environment" and "Release" rows with the shared hover card, Settings' environments list, the sidebar's Releases row, the Releases page and the release page with its description editor.

Tasks:
1. `code/where-card.ts`: the one hover card (hover, focus, tap at 390; opens after the app's menu motion), fed by `GET /issues/:key/environments`, cached per page.
2. `issues/details-rail.html`: "Environment" right after Sprint, then "Release".
3. `settings/code-section.*`: Environments list (reorder, More with Edit and Remove, "Add an environment"), using `settings/row-moves.ts` and `row-editing.ts`.
4. `shell/project-nav.ts`: "Releases" row for a delivery project with two environments (from the code store, read once per project).
5. `code/releases-page.ts` (route `projects/:key/releases`): Next release with "Cut release" (primary), the On {environment} sections, Every release rows; the two-environments line.
6. `code/release-page.ts` (route `projects/:key/releases/:name`): header, Details, the Description card reusing `issues/description-editor.ts` and `description-card.ts` (Draft from the issues, Edit, Save ⌘↵, Cancel), warnings, Issues with "on staging"; "Copy as Markdown".
7. Styleguide entries; flow `e2e/flows/releases.spec.ts` (seed, add three environments in settings, signed pushes to main and release/staging, the Details row and its card, Next release and On dev, Cut release, draft, save, copy as Markdown, a push to production ships it; 390; both themes; axe).

Files owned: `code/where-card.ts`, `code/releases-page.*`, `code/release-page.*`, the rows in `details-rail.html`, the environments part of `settings/code-section.*`, `project-nav.ts`'s row, two routes, `e2e/flows/releases.spec.ts`. Assumes of lane API: `codeIssueEnvironmentsSchema`, `codeReleasesSchema`, `codeReleaseSchema`, `codeReleaseCutSchema`, `codeReleasePatchSchema`, `codeReleaseDraftSchema`, `codeEnvironmentCreateSchema`, `codeEnvironmentPatchSchema` and their routes. Merge bar: matches round 2 at take A by screenshot; one hover card everywhere; "Cut release" in the accent; no count on any Releases screen; the description editor is the issue's; keyboard reaches every hover card.

## Risks

1. **Connecting GitHub is the one path no test drives end to end.** The manifest post needs its own CSP page, a private App installs only on its owner (hence the organisation field), and the redirect URLs must match `WILCO_BASE_URL` exactly. Before the owner's first click, the controller connects a throwaway GitHub organisation by hand on a public HTTPS tunnel and records the result.
2. Webhooks need an HTTPS address GitHub can reach; a local install sees nothing until it has one.
3. Inline webhook work could near 10 s on a 2048-commit push; measured in delivery 1's e2e with a full-size payload.
4. Shipped detection by "every issue on production" can ship a release early when it holds issues that reached production another way; the warnings show it.
5. Within each lane two deliveries edit the same files (`settings/code-section.*` in 2 then 4; `mcp.ts` and `tools.ts` in 1 then 3); the later one rebases. Across lanes only `packages/contracts/src/code.ts` is shared, and it changes only through the controller.
6. Environments added after pushes were heard start empty, so a first Releases page can say "Nothing waits" though code is on staging: the owner adds environments right after connecting, and the release flow seeds them before its pushes.
