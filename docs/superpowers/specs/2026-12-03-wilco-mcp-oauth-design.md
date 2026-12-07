# wilco MCP sign-in (OAuth): design (2026-12-03)

**Inputs.** `.superpowers/sdd/mcp-connect/`: `proposal.md` (Option B), `research.md` (the MCP authorization spec 2026-07-28 and how clients behave), `code.md` (the token model and handler, "A1"), `live.md` and `live-2.md`. Also the SDK client `@modelcontextprotocol/client` 2.4.0, read in `node_modules`: it builds the path-inserted well-known URLs for an issuer with a path, sends `resource`, and checks `iss`.

**What this changes.** `2026-11-19-wilco-design.md` §10, "OAuth later", said OAuth gets its own path, `/mcp` stays token-only and never points to OAuth metadata, and no metadata is published at the site root. The owner approved OAuth for a separate path only (first A, then B). This design keeps every word of that line: `/mcp` and the site root do not change. Plan: `docs/superpowers/plans/2026-12-03-wilco-mcp-oauth.md`.

## Intent

Connecting takes one line and one click. The person runs `claude mcp add --transport http wilco <base>/mcp/oauth` (or Codex's line). The browser opens wilco's consent page. The person clicks Allow, and nothing is copied. What the assistant holds is an ordinary wilco personal token, so revoke, limits, audit and the token list work as they do today.

## Where it works

| Base URL | OAuth | Why |
|---|---|---|
| `https://` on a public domain | Claude Code, Codex, claude.ai, Claude Desktop connectors | Anthropic's cloud reaches it |
| `https://` behind a VPN | Claude Code, Codex | Anthropic's cloud cannot reach it, so claude.ai and Desktop connectors cannot connect |
| `http://localhost` or a loopback address | Claude Code, Codex | Clients allow plain http for OAuth on loopback only |
| `http://` on any other host (`http://wilco.lan`) | No | Clients refuse OAuth over plain http. The token way stays |

**OAuth is on only when the base URL is `https:`, or `http:` with a loopback host** (`localhost`, `127.0.0.1`, `[::1]`). Otherwise `/mcp/oauth` and its two metadata documents answer the JSON 404, and the connect page shows the token way only. No setting is added.

## Decisions

### 1. The path is `/mcp/oauth`

- **The MCP endpoint is `<base>/mcp/oauth`.** The same `McpHandler` serves it, with the same tools and the same token checks. Only its 401 is different (decision 9).
- **Why this name.** It sits under the existing `/mcp` mount in `app.ts`, and `NOT_THE_APP` already keeps `/mcp/*` away from the web app. So it needs no new mount and no change to the static rule. The one line reads plainly: `…/mcp/oauth`.
- **`/mcp` does not change.** Its 401, its body and its `WWW-Authenticate` stay word for word, and three specs pin them. `/.well-known/oauth-protected-resource`, `/.well-known/oauth-protected-resource/mcp`, `/.well-known/oauth-authorization-server` and `/.well-known/openid-configuration` stay the JSON 404. So a client configured with a token on `/mcp` never sees OAuth, and the Cursor concern of §10 cannot arise.
- **A token works on both paths.** An OAuth-issued token is a personal token, and a token made on the connect page works on `/mcp/oauth` too. Both paths are the same resource server of the same wilco. Tokens are never passed to any other service, so the spec's audience rule holds.

### 2. Discovery: two documents, path-inserted only

- **Issuer: `<base>/mcp/oauth`.** It has a path, so its metadata lives under the path and never at the root.
- **Protected resource metadata (RFC 9728)** at `GET /.well-known/oauth-protected-resource/mcp/oauth`:
  `{ resource: "<base>/mcp/oauth", authorization_servers: ["<base>/mcp/oauth"], scopes_supported: ["issues:read", "issues:write"], bearer_methods_supported: ["header"], resource_name: "wilco" }`.
  `resource` must equal the URL the person typed, because the SDK client and claude.ai both check it.
- **Authorization server metadata (RFC 8414)** at `GET /.well-known/oauth-authorization-server/mcp/oauth`:
  - `issuer`: `<base>/mcp/oauth`.
  - `authorization_endpoint`: `<base>/connect/authorize`, the web consent page.
  - `token_endpoint`: `<base>/api/v1/oauth/token`.
  - `registration_endpoint`: `<base>/api/v1/oauth/register`.
  - `response_types_supported: ["code"]`, `grant_types_supported: ["authorization_code"]` and `code_challenge_methods_supported: ["S256"]`. Without the last one, clients must refuse.
  - `token_endpoint_auth_methods_supported: ["none"]`, `scopes_supported` as above, and `authorization_response_iss_parameter_supported: true`.
  - `client_id_metadata_document_supported: true` only where CIMD is on (decision 4, "CIMD, built 2026-12-05"). No `offline_access`, no `revocation_endpoint`, and no OIDC document.
- **Why these URLs work.** With an issuer that has a path, the SDK client tries `/.well-known/oauth-authorization-server/mcp/oauth` first. That is `buildDiscoveryUrls` in 2.4.0. RFC 8414 lets the endpoints sit outside the issuer's path. This proves the SDK client only. The Claude Code release people use and Codex stay unverified until the live check (plan, step 2). If either cannot use an issuer with a path, the owner decides; the metadata does not move to the root on its own.
- **How the documents are served.** Both are mounted in `configureApp` before Nest, like `McpHandler`, and answer GET on their exact paths only, as `application/json`. Every other `/.well-known/*` stays the JSON 404.

### 3. Our own small authorization server, not a better-auth plugin

- **Ours, in `apps/api/src/oauth/`.** The research priced it at 9 to 12 h and recommended it.
- **What it issues.** The access token is an `api_token` secret (`wilco_` plus 64 hex). Everything downstream stays as it is: `bearerToken`, `authenticate`, `stillActive`, the limiters, `revokeLimitedTo`, disabling a person, audit, the token list and Revoke. A revoke still stops the assistant at once.
- **Why not better-auth's `@better-auth/mcp` or `oauth-provider`.**
  - It means about seven new tables and an upgrade.
  - Its JWT access tokens would be a second credential that `/mcp` must accept, and revoking one would not take effect at once.
  - Its consent body has no projects or expiry.
  - The packages are about 3.5 months old.
  - It pays off only if wilco wants a general OAuth server, which it does not.

### 4. Client registration: DCR now, CIMD next

- **v1 ships dynamic client registration (DCR, RFC 7591) only.**
  - Claude Code, Codex and claude.ai all fall back to DCR when the metadata does not advertise CIMD.
  - DCR is deprecated in the 2026-07-28 spec but supported for at least 12 more months.
  - It needs no outbound fetch, which matters for an install behind a VPN with no internet access. If such an install advertised CIMD, a client that prefers CIMD would choose it, wilco could not fetch the client's document, and the client might not fall back.
  - Under DCR, a `client_id` belongs to one registration, which in practice is one install of a client. Decision 8 relies on that.
- **`POST /api/v1/oauth/register`**, public, JSON only: any other `Content-Type` answers 400 `invalid_client_metadata` before the limit counts it, so a page on another site cannot register clients or spend a visitor's limit with a form post. It is not behind the session guard or the Origin check, because CLI clients send no Origin.
  - **`redirect_uris`.** One to five. Each is at most 2000 characters, has no fragment, no user info and no backslash, and is either `https:` or `http:` on a loopback host. Anything else, custom schemes included, is refused with `invalid_redirect_uri`.
  - **`client_name`.** Cleaned with `cleanClientName` and cut to 100 characters, or "Assistant" when absent. It is shown as untrusted text, never as a fact.
  - **`token_endpoint_auth_method`.** The answer always says `none`, and no client secret is ever made. `grant_types` answers `["authorization_code"]` and `response_types` answers `["code"]`. Unknown fields are ignored.
  - **The answer.** 201 `{ client_id, client_id_issued_at, client_name, redirect_uris, token_endpoint_auth_method: "none", grant_types, response_types }`. `client_id` is random and opaque.
  - **Limits.** 20 registrations per address per hour (an IPv6 address counts by its /64), then 429 with `Retry-After`. Every registration also deletes clients older than 24 hours that never got a token and have no live code. At most 1,000 registered clients have no token: a new registration makes room by deleting the oldest registered clients with no token and no live code, so many addresses together cannot grow the table without bound either, and cannot close registration for everyone (security review A2-6, 2026-12-07; before, the 1,001st answered 429 for an hour).
- **CIMD later, when DCR's end is announced or a client needs it** (3 to 5 h). It needs:
  - a setting that is off on installs without outbound HTTPS;
  - fetching only `https:` URLs with a path, with no redirects, the host resolved once and that address pinned, private, loopback, link-local and special-use addresses refused, at most 5 KB, and at most 5 s;
  - a check that the document's `client_id` equals its URL;
  - redirect URIs taken from the document;
  - the client host shown on the consent page;
  - the localhost-only warning;
  - the decision 8 key changed, because every install of a CIMD client shares one `client_id`.
- **CIMD, built 2026-12-05** (`apps/api/src/oauth/client-document.ts`):
  - **The setting.** `WILCO_MCP_CIMD`, defaulting to `WILCO_PUBLIC`. A public install reaches the internet, and claude.ai prefers CIMD there. An install on a company network often has no way out, and a client told CIMD works does not fall back to DCR, so a wrong "on" breaks sign-in while a wrong "off" only means DCR. Where it is on, the authorization server metadata adds `client_id_metadata_document_supported: true`. DCR stays on either way.
  - **Which ids are fetched.** An `https:` URL exactly as the URL parser writes it back (so no dot segments, default port or case to rewrite), on port 443 only, with a path other than `/`, no user info, no fragment, at most 2000 characters. With the setting off such an id is an unknown client, even when a row is left from when it was on.
  - **The fetch.** The host is resolved once. Every address it answers must be public: not this host, private, link-local, carrier NAT, documentation, benchmarking, multicast or reserved for IPv4; for IPv6 only global unicast (2000::/3) outside 6to4, Teredo, NAT64-style and documentation ranges, so an IPv4-mapped address is refused too. The connection is pinned to the first address through `lookup`, so TLS still checks the name, and made with `agent: false`, so a proxy Node takes from the environment (`NODE_USE_ENV_PROXY`, `HTTPS_PROXY`) never carries it. Any network error (a reset, a socket closed mid-body) is a refusal like the others. Only a 200 is read, so no redirect is followed; the media type must be `application/json` (parameters ignored); at most 5 KB, counted as it arrives; 5 s in all, DNS included. `Accept: application/json`, `User-Agent: wilco`.
  - **The document.** Its `client_id` must equal the URL exactly. `redirect_uris`: 1 to 5, each passing DCR's redirect rule. `token_endpoint_auth_method` absent or `none`. The name is the document's `client_name`, cleaned as at registration (which also drops the Hangul fillers, the Braille blank and the line and paragraph separators), without brackets of any kind (`\p{Ps}`, `\p{Pe}`), so it cannot fake a host of its own. The client's row is named with the URL's host after it, which is what the fetch proved: "Claude Code (claude.ai)". The name is cut at a code point so that the host always fits in the 100 UTF-16 units the token name allows; a host over 90 characters is refused; with no `client_name` the host alone. A refusal reads as an unknown client (the invalid-link page) and is logged as `oauth client document refused` with its reason and the setting's name.
  - **Cache and limit.** A document is kept 5 minutes in memory (claude.ai's own `max-age`), so the preview and the Allow fetch once. Each person fetches at most 30 new documents in 10 minutes. Fetches happen only on the consent page's two routes, which need a session.
  - **The row.** Allow upserts the client into `oauth_client` (id the URL, name and redirects from the document, `created_at` renewed), in the transaction that stores the code, for the code's and the token's reference. The token endpoint is unchanged. CIMD rows do not count toward the 1,000 unused clients DCR keeps, and are never the ones a registration deletes to make room (a member's Allows must not use up registration's room), and the same cleanup of unused clients (no token in a day, no live code) runs on every CIMD Allow as well as on a registration.
  - **Decision 8 for CIMD.** A CIMD client's new token replaces nothing and counts toward the cap of 20, and the consent page shows no "Replaces its earlier connection". A consent-page choice could bring replacement back; it needs a prototype first.
  - **The consent page** shows a CIMD client's name in the heading and the host apart from it, "Its details come from claude.ai.", with the whole client id quietly below (`--fs-small`, `--text3`). The token form's default name is the name alone. It still shows the redirect host, and its "wilco cannot confirm this name" line shows for every client, which covers the localhost-only warning.
  - **Tests.** Unit (`client-document.spec.ts`): addresses, URL shapes, SSRF refused before any connection, a host answering a public and a private address, and redirect, media type, size, time, `client_id`, redirects and auth method against a local server. API e2e (`mcp-oauth-cimd.e2e-spec.ts`): through `Config.clientDocumentNet`, a test hook that no environment variable sets and production refuses, which sends only `cimd.example.com` to a local document server.

### 5. Redirect URIs and the authorization request

- **Matching.** For `http:` on a loopback host, the port is ignored and everything else must match exactly (RFC 8252 §7.3), because clients pick a free port on every login. Every other URI must match exactly.
- **Which redirects Claude Code and Codex register under DCR is unknown.** The live check (plan, step 2) records them.
- **The request is read the same way in all three places** (the preview, the decision and the token exchange), by one function. In order:
  1. **Not redirectable.** If `client_id` is unknown, or `redirect_uri` is missing or unregistered, the answer is an error and the consent page shows the invalid-link state. Nothing is ever sent to an unverified redirect. A client id that cleanup removed (decision 4) also lands here, and the client never learns why, so the words say what to do: "This sign-in link is not valid. In your assistant, clear wilco's sign-in and connect again (Claude Code: /mcp, then Clear authentication)."
  2. **Redirectable, with `state` and `iss`:**
     - `response_type` other than `code` → `unsupported_response_type`;
     - `code_challenge` missing or not 43 to 128 unreserved characters, or `code_challenge_method` other than `S256` → `invalid_request`;
     - `resource` present and not `<base>/mcp/oauth` → `invalid_target` (RFC 8707);
     - `state` longer than 1000 characters → `invalid_request`.
  3. **`scope`.** Unknown scopes are ignored. It only preselects the access on the consent page (decision 7).

### 6. Authorization codes

- A code is 32 random bytes in base64url. Only its SHA-256 is stored, in `oauth_code`.
- It lives 60 seconds and works once.
- It is bound to the client, the exact `redirect_uri` string, the PKCE challenge, the `resource`, the person, the consenting session, and the choices made on the page (name, access, projects, expiry).
- **Consumed in one statement:** `update … set used_at = now() where code_hash = $1 and used_at is null and expires_at > now() returning …`.
- **A code presented twice** revokes the token minted from it (`oauth_code.token_id`, audit `token_revoked` with reason `code_reused`) and answers `invalid_grant`.
- Each write to `oauth_code` also deletes codes that expired more than an hour ago.

### 7. The consent page

- **`/connect/authorize` in the web** is the `authorization_endpoint`. The client opens it in the browser with the OAuth parameters in the query.
- **Signed out.** The `signedIn` guard sends the person to `/sign-in?next=<path and query>`. Sign-in returns there: Google's `callbackURL` and the dev sign-in both take `next`. `next` is taken only when it is a same-origin path, starting with `/` and not with `//` or `/\`. Today the guard has no way back, so this is new.
- **Reading the request.** The page calls `GET /api/v1/oauth/authorize?<params>` (session). That runs decision 5 and answers one of:
  - `{ client: { name, redirectHost }, access, earlier: { lastUsedAt } | null }`;
  - `{ error, redirect }`. The page goes to `redirect` by itself only when it is a loopback URL. For an `https:` redirect it shows the error and the host with a "Back to <host>" link the person clicks. Anyone can register an https redirect, so going there unasked would make wilco an open redirector, right after its own sign-in too;
  - `{ error, redirect: null }`, and the page shows the invalid-link state.
- **What the page shows** (mockup first, CLAUDE.md "UI rules"):
  - The heading "Connect <client name> to wilco", and who the person is ("As Anna K.").
  - The redirect host: "It returns to localhost." Under it: "wilco cannot confirm this name. Allow only if you started this yourself." DCR names are self-chosen, so this line shows for every client. It also covers the spec's localhost-only warning.
  - When `earlier` is set: "Replaces its earlier connection, last used 3 hours ago." (decision 8)
  - The token form, reused (`token-form.ts`): the name filled with the client's name, the access preselected from `scope` (Read and change when `issues:write` is asked for or no scope is given, which is the form's default; Read when only `issues:read` is asked for), the projects and the expiry. The person can change any of them.
  - The buttons are Deny and Allow, instead of Cancel and Create token.
- **Allow or Deny** sends `POST /api/v1/oauth/authorize`, with the session and the Origin guard as for every web write. The body is the OAuth parameters, `decision: "allow" | "deny"` and, for Allow, the `createTokenSchema` fields.
  - **Allow** first runs the same checks `TokenService.create` will run at the exchange: the person is still active, every project in the limit is visible, and the cap of 20 counting the replacement. So a refusal shows in the browser, in the token page's own words. Then it stores the code and answers `{ redirect: "<redirect_uri>?code=…&state=…&iss=…" }`.
  - **Deny** answers `{ redirect: "<redirect_uri>?error=access_denied&state=…&iss=…" }`.
  - The page then calls `location.assign(redirect)`. It does not post a form, because CSP `form-action 'self'` would block a form post that redirects to a loopback callback.
- **Consent is asked every time.** Nothing is remembered.

### 8. Re-consent replaces the client's earlier token

- **The key is (person, `client_id`).** `api_token` gets `oauth_client_id`. When a token is minted for a client, the person's live tokens for that same `client_id` are revoked in the same transaction, before the cap is counted. Each gets the audit entry `token_revoked` with reason `replaced`.
- **Why it should be safe under DCR, unverified.** The expectation is that each install registers its own client, so a second computer gets its own `client_id` and keeps its own token. claude.ai is expected to use one registration per connector, and its tokens belong to each person, so members would not replace each other. No source confirms either. The live check (plan, step 2) logs in twice from one install and once from a second, and compares the `client_id`s.
- **What rides on it.** If a client registers again at every login, replacement never fires and the cap of 20 fills over time. An office behind one address could then also reach the 20 registrations an hour. If two installs share one `client_id`, the second login signs out the first. Either way, the rule changes before delivery 3.
- **When CIMD arrives** (decision 4), every install of a client shares one `client_id`, and this key would sign out the other computer. CIMD must therefore come with a different rule, for example a checkbox on the consent page. As built, a CIMD client's tokens replace nothing (decision 4, "CIMD, built 2026-12-05").

### 9. `/mcp/oauth`'s 401 and the failure limit

- `EXACT_PATH` becomes `/mcp` or `/mcp/oauth`. The handler knows which one was asked.
- **On `/mcp/oauth`, a missing or bad bearer gets 401** with `WWW-Authenticate: Bearer resource_metadata="<base>/.well-known/oauth-protected-resource/mcp/oauth", scope="issues:read issues:write"`. A bad bearer also gets `, error="invalid_token"`.
  - The JSON body keeps the codes `token_required` and `invalid_token`.
  - Its words are "Sign in again from your assistant: in Claude Code run /mcp, in Codex run codex mcp login wilco." It does not send the person to `/connect` for a token.
  - Decision 16 still holds: one answer for every bad token.
- **A missing bearer on `/mcp/oauth` does not count toward the failure limit** (30 per address per 10 minutes). It is the normal first step of every login, and behind a VPN a whole office may share one address. A bad bearer still counts, as on `/mcp`.

### 10. The token endpoint

- **`POST /api/v1/oauth/token`**, public, outside the Origin check, `application/x-www-form-urlencoded` (Nest's urlencoded parser, already on). Every answer has `Cache-Control: no-store`.
- **Input.** `grant_type=authorization_code` (otherwise `unsupported_grant_type`), plus `code`, `code_verifier`, `redirect_uri`, `client_id` and an optional `resource`.
- **Checks, in order:**
  1. The code is consumed (decision 6).
  2. `client_id` and `redirect_uri` equal the code's. This is an exact string match, because the redirect was already matched at authorize.
  3. `BASE64URL(SHA256(code_verifier))` equals the challenge, compared in constant time.
  4. `resource`, when sent, equals the code's.
  Any failure answers 400 `invalid_grant`; an unknown client answers `invalid_client`.
- **Minting.** The endpoint has no session, so `Access` is rebuilt from the consent:
  - The consenting session (`oauth_code.session_id`) must still exist and be unexpired. A sign-out within the 60 seconds ends the grant.
  - The bindings are read fresh with `membership.bindingsOf`. `stillActive` checks only the person and the bindings for a session caller, so the session check above is the endpoint's own.
  - The caller is `{ ...originOf(headers), via: 'web', userId, credential: { kind: 'session', id: sessionId } }`. The grant was made on wilco's page, and `via` gains no new value.
  - Then `TokenService.create(access, input, { oauthClientId })`.
- **Refusals from `create`** (cap, disabled person, lost project, no role) answer `invalid_grant`, with the refusal's message as `error_description`.
- **The answer:** 200 `{ access_token, token_type: "Bearer", expires_in, scope }`.
  - `expires_in` is the seconds until the token's `expires_at`.
  - `scope` is the access granted. It may be narrower than what was asked, which OAuth allows.
- **No refresh token.**
  - No client in the research needs one. Claude Code, Codex and claude.ai all run the login again after a 401.
  - The spec makes refresh tokens a MUST-rotate only when they are issued.
  - The token lasts as long as the expiry chosen on the page (7 to 365 days). When it ends, the assistant opens the consent page again.

### 11. Errors

- **Authorize** (decision 5): the redirectable errors go to the client's redirect with `error`, `error_description`, `state` and `iss`. The others show on the page. The preview and decision routes answer wilco's usual JSON errors to the page.
- **Token and register** use OAuth's own shape, `{ error, error_description }`, with 400. 429 carries `Retry-After`. These routes write their bodies themselves, so the ErrorFilter's wilco body never reaches an OAuth client.
- **`iss`** is in every authorization response, success or error (RFC 9207), and the metadata says so. The SDK client checks it.

### 12. Rate limits

All of these live in memory, like today's (one process).

| What | Limit | On excess |
|---|---|---|
| Register | 20 per address (an IPv6 one by its /64) per hour; past 1,000 clients without a token, the oldest go | 429 |
| Token: failed exchanges | 30 per address per 10 minutes (`FAILURES_PER_ADDRESS`, its own bucket) | 429 |
| Authorize preview and decision | none of its own (the session routes have no limit today) | — |
| `/mcp/oauth` calls | the same per-token limits as `/mcp` | 429 |

### 13. Audit and logs

- **`token_created`** for an OAuth token gets `oauthClientId` and `clientName` in its details.
- **`token_revoked`** gets the reasons `replaced` and `code_reused`.
- **Registration is not audited**, because anyone may register. A log line names the client id and the address.
- **Logs never hold** a code, a verifier, a secret or a redirect's query.

### 14. The connect page

When the token list says OAuth is on, a new first section appears. `tokenListSchema` gains `oauthUrl: string | null`, which is null when OAuth is off.

- **"Connect in one line"**, with the existing Claude Code and Codex switch:
  - **Claude Code:** `claude mcp add --transport http wilco <oauthUrl>`, then "Run /mcp in Claude Code and choose wilco. Your browser opens wilco: click Allow." A short note: "Added wilco with a token before? Run `claude mcp remove wilco` first." Claude Code does not fall back to OAuth while a header is set.
  - **Codex:** `codex mcp add wilco --url <oauthUrl>`, then "If no browser opens: `codex mcp login wilco`." The live check confirms which one is needed.
- **"Add to Claude" button**, shown only when the base URL is `https:` and its host is not loopback. It opens `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=wilco&connectorUrl=<percent-encoded oauthUrl>`. The note under it: "Claude connects from Anthropic's servers, so this address must be reachable from the internet. Behind a VPN, use Claude Code or Codex."
- **"Or create a token"** follows: today's flow, unchanged, for headless runs, plain-http installs and other assistants.
- **When `oauthUrl` is null,** the page is exactly today's.
- **OAuth tokens in the list** are ordinary rows. Their name is the client's name, and Revoke works as before.
- **Changed the same night (connect-simple, approved by the owner 2026-12-03).** The page became "What do you use?" with steps per assistant and "Your connections" (sign-ins and tokens in one list, `kind` and `clientName` on each token). "Add to Claude" now needs `WILCO_PUBLIC=true` as well as https, because wilco cannot tell a public address from one behind a VPN; without it Claude Desktop gets an add-on (`GET /connect/wilco.mcpb`, the pinned `mcp-remote` bridge with a manifest for this install, public, built once at start) and claude.ai says why it cannot connect. Nothing about `/mcp` or `/mcp/oauth` changed. The prototype and its words: `.superpowers/prototypes/connect-simple/`.

### 15. README

The "Connect an assistant" section leads with the OAuth lines for Claude Code and Codex, then the claude.ai button and its public-HTTPS condition (not behind a VPN), then the token way, used for plain-http installs other than localhost, CI and other clients. It also fixes the place of the page: it is in the sidebar.

## Data

Migration `0030_mcp_oauth`:

- **`oauth_client`:** `id text primary key`, `name text not null`, `redirect_uris text[] not null`, `created_at timestamptz not null default now()`. `id` is text so that a CIMD URL fits later.
- **`oauth_code`:**
  - `code_hash text primary key`;
  - `client_id` → `oauth_client` on delete cascade;
  - `user_id` → `user`, and `session_id`;
  - `redirect_uri`, `code_challenge`, `resource`;
  - the choices: `name`, `scope`, `project_ids uuid[]` and `expires_in_days int`;
  - `expires_at`, `used_at`, and `token_id` → `api_token` on delete set null.
- **`api_token.oauth_client_id text null`** → `oauth_client` on delete set null.
- The app role may select, insert, update and delete on both new tables.
- It already inserts `api_token` rows, so the new column is set on insert. It gets no update grant on it, because a token's client never changes (column grants as in `0028`).

## Left out

- **Refresh tokens and rotation** (decision 10).
- **Step-up with 403 `insufficient_scope`.** A read token never sees write tools, so the case does not arise.
- **`revocation_endpoint` (RFC 7009).** Revoke is on the connect page.
- OIDC, PAR, DPoP, and remembered consent.
- **CORS on the metadata and token routes** for browser-based MCP clients.
- **Clients older than protected resource metadata** (the 2025-03-26 spec). They look for `/.well-known/oauth-authorization-server` at the root, which stays a 404, so they cannot sign in. They can still use a token on `/mcp`.
- **Cursor and other clients with custom-scheme redirects:** refused by decision 4's redirect rule.
- **claude.ai and Claude Desktop connectors on localhost, a LAN or behind a VPN:** impossible, because they connect from Anthropic's cloud. Desktop's local bridge (`mcp-remote`, `.mcpb`) is not part of this.
- **claude.ai against a public install is unverified.** No public install exists yet. The SDK's Host and Origin guards accept only the base URL's hostname, so a public install must use its public name as the base URL. Whether Anthropic's requests carry an Origin that the guard refuses is unknown until a public install exists.
- **The Claude Code plugin** (`plugins/claude-code`) still uses a token. Pointing it at `/mcp/oauth` with no token is a follow-up.
