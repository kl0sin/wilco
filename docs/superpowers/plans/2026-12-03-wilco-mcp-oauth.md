# wilco MCP sign-in (OAuth): implementation plan (2026-12-03)

**Design.** `docs/superpowers/specs/2026-12-03-wilco-mcp-oauth-design.md`, cited by its decision numbers.

**Branches and landing.**

- **Branch:** `feat/mcp-oauth`, in the worktree `../wilco-oauth`, from `main` 75b4c2c.
- **Two deliveries plus a live check between them:**
  - Delivery 1: the API, contracts and migration.
  - Step 2: the live check with real clients, before any web work.
  - Delivery 3: the web and the README.
- Each delivery gets one review and one fix pass. Delivery 1 also gets a security review, because it is new security code.
- `main` moves once, after delivery 3, through the `land` skill with the checks `scripts/affected.mjs` picks.
- **Migration:** `0030_mcp_oauth`.
- **Size:** about 10 to 13 h. That is 5 to 6 h for the API, 1 h for the live check, 3 to 4 h for the web including the mockup, and 1.5 to 2 h for the reviews.

**Rules for every task.**

- Specs first, with the failing run kept.
- Invented data only: Anna K., Jan S., Dispatch DSP and Depot floor DPF, at `example.com`.
- **These must stay unchanged:**
  - `/mcp`'s 401 words and header;
  - the specs that pin them (`mcp-http.e2e-spec.ts:142,176`, `access-leaks.e2e-spec.ts:314`);
  - the root and `/mcp` well-knowns, which answer 404.
- Logs never hold a code, a verifier, a secret or a redirect's query.
- Checks go through `scripts/heavy.py`, as `CLAUDE.md` says. API e2e specs run on a test database of the task's own, dropped at the end.

## Delivery 1: the API, contracts and migration

After this delivery, a client can register, a signed-in session can approve through the API, and the code can be exchanged for a token that works on `/mcp/oauth`. The web is unchanged.

1. **Contracts** (`packages/contracts/src/oauth.ts` and its spec, plus `tokens.ts`).
   - The registration request and answer (decision 4).
   - The authorization parameters (decision 5), the preview answer, and the decision body: the parameters, `decision`, and `createTokenSchema`'s fields for Allow (decision 7).
   - `tokenListSchema.oauthUrl: string | null`.
   - Spec: the redirect URI rules (https; loopback http; refused: custom schemes, fragments, user info, over 2000 characters, more than 5 URIs), the challenge's shape, and the length of `state`.
   - Then `pnpm --filter @wilco/contracts run build`.
2. **Migration** (`0030_mcp_oauth.ts`, its entry in `index.ts`, and `db.types.ts`), as the design's "Data" says.
   - `test/grants.e2e-spec.ts` covers the new tables' grants, and that the app role cannot update `api_token.oauth_client_id`.
3. **`apps/api/src/oauth/`, the pure parts** (unit specs):
   - `redirect.ts`: `redirectMatches(registered, asked)`, where loopback http ignores the port and everything else matches exactly. Spec: `http://localhost/callback` against `http://localhost:53172/callback`, `http://127.0.0.1:8/cb` against `http://127.0.0.1:9/cb`, `https://a.example.com/cb` against `https://a.example.com:444/cb` (refused), and a path or query difference (refused).
   - `pkce.ts`: S256 with a constant-time compare. Spec: RFC 7636 appendix B's vector.
   - `request.ts`: `readAuthorizationRequest(params, client)`, decision 5's order. It answers "not redirectable", "redirect with error" or valid. Spec: one case per error, and `iss` and `state` present on every redirect.
   - `availability.ts`: `oauthBase(config)`, the `/mcp/oauth` URL or null (https, or http on a loopback host). Spec: `https://wilco.example.com`, `http://localhost:3000`, `http://127.0.0.1:3170`, `http://[::1]:3000`, `http://wilco.lan` (null).
4. **`TokenService`** (`token.service.ts` and its spec).
   - `create(access, input, { oauthClientId }?)`. With a client, it revokes the person's live tokens of that client inside the transaction, before the cap count, with audit `token_revoked` reason `replaced`. It stores `oauth_client_id`, and adds `oauthClientId` and `clientName` to `token_created`.
   - `check(access, input, { oauthClientId }?)`: the same checks without the insert, for the consent decision (decision 7). Its refusals are the create's own.
   - `list` answers `oauthUrl`.
5. **The OAuth routes** (`apps/api/src/oauth/oauth.controller.ts`, `oauth.service.ts`, `oauth.module.ts`).
   - **The metadata documents**, mounted in `configureApp` before Nest on their two exact paths, GET only (decision 2). They answer 404 when `oauthBase` is null.
   - **`POST /api/v1/oauth/register`:** `@Public`, its own limiter, and cleanup (decision 4).
   - **`GET /api/v1/oauth/authorize` and `POST /api/v1/oauth/authorize`:** session, the preview, and Allow or Deny (decision 7). Codes as decision 6 says.
   - **`POST /api/v1/oauth/token`:** `@Public`, form-urlencoded, `no-store`. Its checks run in decision 10's order. It rebuilds `Access` from the consenting session, reuse revokes the token minted from the code, and refusals map to `invalid_grant`. It has its own failure limiter.
   - **The bodies.** OAuth errors are written by the routes (decision 11), never through the ErrorFilter.
6. **`McpHandler`** (`mcp.handler.ts`).
   - `EXACT_PATH` takes `/mcp/oauth` as well. When `oauthBase` is null that path answers 404.
   - On `/mcp/oauth`, the 401 carries `resource_metadata` and `scope`, plus `error="invalid_token"` for a bad bearer, in the design's words.
   - A missing bearer there does not hit the failure limiter (decision 9).
7. **API e2e spec** `apps/api/test/mcp-oauth.e2e-spec.ts`, on database `wilco_test_oauth`:
   - **The whole flow, driven by `@modelcontextprotocol/client` 2.4.0's OAuth provider** (already a dev dependency). Discovery runs from the 401, then registration, then an approval through `POST /api/v1/oauth/authorize` as Anna's session, then the exchange, then `tools/list` on `/mcp/oauth`. This proves the SDK client accepts our metadata, `resource` and `iss`.
   - **Codes:** a second exchange of a code answers `invalid_grant` and revokes the token. Also refused: an expired code (the clock moved through SQL), a wrong verifier, a wrong redirect, a wrong client and a wrong `resource`.
   - **Consent:** Deny gives `access_denied` with `state` and `iss`. A limited consent gives a token limited to DPF. A second consent by the same client revokes the first token, and another client's token stays. Sign-out before the exchange answers `invalid_grant`.
   - **Refusals:** registration of a custom scheme, of over 5 URIs, and the 21st registration in an hour (429). An unknown client or redirect at the preview is not redirectable. Missing PKCE or `plain` answers `invalid_request` with a redirect that has `state` and `iss`. The page's rule (go by itself only to loopback, decision 7) is covered by the web spec in delivery 3.
   - **`/mcp` untouched:** its 401 words and header as pinned, and four 404s for the root well-knowns and `/.well-known/oauth-protected-resource/mcp`.
   - **Plain-http LAN base** (config `http://wilco.lan`): `/mcp/oauth` and both documents answer 404, and the token list says `oauthUrl: null`.
   - The existing specs this touches: `tokens.e2e-spec.ts` (`oauthUrl`) and `mcp-http.e2e-spec.ts` (unchanged words).
8. **Checks.** Format, script tests, and typecheck and lint for contracts and api. The unit specs changed, the API e2e specs above, then one review, a security review, and one fix pass.

## Step 2: the live check with real clients

This runs before any web work. It proves the shapes nobody has seen: which redirects Claude Code and Codex register, whether they send `resource`, whether they accept the issuer with a path, and whether Codex opens the browser on `add`.

- **Where.** A slot stack (`WILCO_E2E_SLOT=<letter>`, base `http://localhost:<port>`), from the delivery 1 branch, with dev sign-in on. Never port 3000 or the database `wilco`.
- **A temporary HOME for both clients.** Adding a server writes `~/.claude.json` or `~/.codex/config.toml`, which must not be touched.
- **The keychain.** First find where Claude Code keeps an MCP server's OAuth tokens on macOS. live-2 never ran an MCP login, so its "keychain intact" does not cover this.
  - If they go to the login keychain, list the entries before and after the login, and at teardown delete only the one the login created. Never touch any other entry.
  - `claude mcp add`, `claude mcp login` and `claude mcp list` need no model sign-in, so run them without symlinking `~/Library/Keychains` if they work that way. Symlink it only for the one optional `claude -p` read prompt, as live-2 did.
- **Claude Code.** Run `claude mcp add --transport http wilco <base>/mcp/oauth`, then `claude mcp login wilco --no-browser`.
  - It prints the authorize URL. Approve it with curl as Anna, using a dev sign-in cookie and `POST /api/v1/oauth/authorize` with the URL's parameters. Then call the redirect it answers, which is Claude Code's loopback callback.
  - Then run `claude -p` with one read prompt.
- **Codex.** The same with `codex mcp add wilco --url …` and `codex mcp login wilco`.
- **Record:**
  - the registered `redirect_uris` and `application_type`;
  - the `client_id` of two logins from one temporary HOME and of one from a second HOME: the same id within an install and different ids across installs is what decision 8 needs;
  - the authorize parameters (no values of `code_challenge` or `state`);
  - whether `resource` was sent;
  - the token endpoint's body fields;
  - what each client does on a revoked token (it should ask to sign in again).
- **Afterwards.** Fix delivery 1 if a client needs it. If one cannot use the issuer path, stop and tell the owner; do not move metadata to the root.
- **Teardown:** the slot down, the test database dropped, the temporary HOME deleted, and any keychain entry the logins created removed.

## Delivery 3: the web and the README

1. **Mockup first.** The consent page (decision 7: the normal case, an earlier connection, the invalid-link state, and an error from the form) and the connect page's new first section (decision 14, with and without the claude.ai button). Show both at 1440 and 390, light and dark, as a prototype under `.superpowers/prototypes/mcp-oauth/`. **The owner approves before the build.** The steps below that do not change a look (step 2) may start meanwhile.
2. **Sign-in return** (`session.guards.ts`, the sign-in page, `session.client.ts`).
   - `signedIn` adds `next` with the path and query it was refused.
   - The sign-in page passes a safe `next` (same origin, starting with `/`, not `//` or `/\`) to Google's `callbackURL` and to the dev sign-in, and ignores any other.
   - Unit specs for the accepted and refused `next` values.
3. **The consent page** (`apps/web/src/app/connect/authorize-page.ts`, a route `connect/authorize` with `signedIn`).
   - It reuses `token-form.ts`, adding inputs for the two button labels and the preselected access and name.
   - Allow and Deny use `fetch`, then `location.assign`.
   - Every string goes through `$localize`. The client name is text only.
   - Unit spec: the preview states, the preselect from `scope`, that form errors come from the server's answer, and that an error redirect is followed by itself only for loopback (an https one shows the host and a link).
4. **The connect page** (`connect-page.ts`, `secret-panel.ts` switch reuse, `snippets.ts`).
   - The "Connect in one line" section, shown when `oauthUrl` is set, with the claude.ai button only for a non-loopback https base, and "Or create a token" below it.
   - The `snippets.spec.ts` lines, with `oauthUrl` percent-encoded in the claude.ai link.
5. **Flows** on slot n, `--project chromium chromium-shared`:
   - `e2e/flows/connect.spec.ts` (the new section; the token way unchanged).
   - The new `e2e/flows/connect-authorize.spec.ts`. A client is registered through the API with a loopback redirect, which Playwright routes and records. Then:
     - signed out → sign-in → back on the consent page;
     - Allow with DPF only → the recorded redirect has `code`, `state` and `iss`;
     - the code exchanged through the API → the token row shows in the connect list;
     - Deny → `access_denied`.
6. **README.** The "Connect an assistant" section as decision 15 says.
7. **Checks.** The ui-check of both pages at 1440 and 390, light and dark, with axe. Then format, script tests, typecheck and lint for web, the unit specs changed, the two flows, then one review and one fix pass.

## What to tell the owner when it lands

- **The owner's own `~/.claude.json` already has a `wilco` server** on `http://localhost:3000/mcp` with a token. To try sign-in there, run `claude mcp remove wilco` first, or use another name.
- **The claude.ai button stays untested** until a public HTTPS install exists.
