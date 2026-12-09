# wilco Milestone 2 (Sign-in and roles) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A person signs in with Google or with the development sign-in, gets an organisation role, and sees their face and a user menu in the shell, and every sign-in and every role or disable change is written to an append-only audit log.

**Architecture:** Better Auth runs inside the API at `/api/auth` on the application role, with an allowlist that leaves only its sign-in and session routes reachable. Roles (`role_binding`), disabling a person and the audit log belong to wilco's own services, and a global guard turns the session cookie into one caller object and one CASL ability per request. The Angular app loads `/api/v1/me` once, guards its routes with the answer, and gains a sign-in page, the face component and the user menu.

**Tech Stack:** everything from milestone 1, plus Better Auth 1.7.26, `@casl/ability` 7.1.3 and the menu of `@angular/cdk` 22.3.0.

**Spec:** `docs/superpowers/specs/2026-11-19-wilco-design.md` (sections 6, 7, 8, 9, 14, 15 and milestone 2 in section 17). Mockups: `docs/design/beacon/`.

**Research this plan rests on:** everything is in `.superpowers/research/m2/`: `decisions.md` (the decisions for this milestone), `FACTS.md` and `plan-findings.md` (what was verified by running Better Auth 1.7.26 in NestJS 12, CASL 7.1.3, and the web tasks of this plan), the working code in `auth-snippets.md` and `casl-snippets.md`, and the folder `web-snippets/`, a working version of the contracts file and of every web file of Tasks 9 and 10 whose specs pass (61 tests) with lint, typecheck, build and format. These libraries changed recently: trust these files over memory. Tasks 2, 4, 5 and 6 copy from the two snippet files, and Tasks 5, 7, 8, 9 and 10 start from `web-snippets/`. `.superpowers/` is not tracked by git: the controller makes sure the folder is present in the tree the implementer works in. Where `web-snippets/` and this plan differ (four faces instead of five, the session load in the app initializer, the `@angular/forms` pin, the sign-in route's title, the shared page and focus classes), this plan wins. The snippets were made before milestone 1's fix wave: where a file already exists in the repository (`top-bar.ts`, `top-bar.html`, `app.routes.ts`, `tokens.css`, `scripts/tokens.test.mjs`, `package.json`), change the repository's file and take only this milestone's part from the snippet.

This plan covers milestone 2 only. It builds on milestone 1 as it stands after its final fix wave (`.superpowers/sdd/2026-11-19-wilco-m1-skeleton/final-fix-list.md`): `configureApp(app, config)` and `createApp(config)` in `apps/api/src/app.ts`, a final handler that answers every unmatched request with `{ statusCode: 404, code: 'not_found', message: 'Not found' }` (there is no `ReservedNotFoundModule` any more), response headers including a Content-Security-Policy, the role guard run by `DbModule` at `app.init()` and throwing `RoleGuardError`, `loadConfig` treating an empty value as unset, ports published on loopback only, `scripts/ci.sh` ending with an image build, and in the web app the shared classes `.page`, `.page-title`, `.page-lead` and `.focus-ring` in `src/styles.css`, route titles, a not-found page, and a token test that forbids colour literals outside `tokens.css`.

## Global Constraints

- **Commits.** Each task ends with a checkpoint that lists the files and a suggested message. The implementer leaves the tree ready and does not commit; the controller commits on the milestone branch. No `Co-Authored-By` lines and no mention of AI in commit messages. Never push, never merge, never commit on `main`.
- Never hard-wrap prose in any file (README, comments, messages). One paragraph is one line.
- Nothing from a real company goes into the repository: no names, keys, data or branding. Examples use the invented project "Fleet" (FLT), the domains `example.com`, `example.org` and `example.net`, and the invented people Anna K., Piotr, Jan S. and Tom R.
- No `license` field and no `LICENSE` file: the licence is still not chosen.
- Node `>=24.15.0`, `.nvmrc` holds `24`. In this environment start every shell command that runs `node`, `pnpm` or `ng` with `source ~/.nvm/nvm.sh && nvm use 24 >/dev/null &&`.
- pnpm `12.4.1`, plain workspaces. `minimumReleaseAgeExclude` entries pnpm adds for very recent releases are expected and are kept.
- TypeScript `6.0.3` everywhere, with `strict`, `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. The API is ESM: relative imports end in `.js`.
- Exact pins, no `^` or `~`. The milestone 1 pins stay as they are (`@angular/*` 22.3.0, NestJS 12.5.1, `kysely` 0.29.9, `pg` 8.23.1, `kysely-codegen` 0.20.0, `zod` 4.6.7, `tailwindcss` 4.3.5, `vitest` 5.1.1, `prettier` 3.10.1 and the rest of that plan's list): this milestone changes no existing version. New in this milestone: `better-auth` 1.7.26 (API, Task 4), `@casl/ability` 7.1.3 (API, Task 6), `@angular/cdk` 22.3.0 (web, Task 10, for the user menu: spec section 4 builds interface parts on the CDK) and `@angular/forms` 22.3.0 (web, Task 10: the CDK has a non-optional peer on it, and naming it in `package.json` keeps the version ours instead of leaving it to the lockfile). Nothing else is added. In particular: no `@casl/angular`, no Better Auth client library, no HTTP client library, no TanStack Query, no Playwright, no community NestJS adapter for Better Auth. If a pinned version does not install or its peers clash, stop and report instead of loosening the pin.
- Every task leaves the tree formatted: run `pnpm exec prettier --write` on the files it created or changed before its checkpoint.
- The running API connects only as the application role. The migration role's credentials are used only by the migrate command and by tests.
- All times in the database are `timestamptz`. Primary keys default to `uuidv7()`. Nothing that history points to is hard-deleted, and people in the audit log are referenced by id only: no email address or name goes into `audit_log`.
- Tests run against the real PostgreSQL from `docker compose up -d --wait db`, in the database `wilco_test`, one file at a time, as in milestone 1. No test calls Google: the Google flow is tested with a stubbed token endpoint. Every test that builds the application passes `NODE_ENV: 'test'`, which `testEnv` does.
- The Better Auth and CDK behaviour this plan states was checked by running it (`plan-findings.md`), except where a step says "not run". There the step names the test that pins the behaviour and what to do if the test fails. Do not improvise around a library: stop and report. `skipLibCheck` stays `true`, because Better Auth's own types do not compile without it.
- Schemas in `@wilco/contracts` are written with `zod/mini` (`import * as z from 'zod/mini'`), never classic zod: wrappers are functions (`z.optional(...)`, `z.nullable(...)`, `z.extend(...)`), never methods. The API may use classic zod for its own settings, for Better Auth endpoint bodies and for path parameters.
- Every timestamp in a contract is an ISO 8601 UTC string as `Date.prototype.toISOString()` produces it, never a raw database value.
- Every user-facing string in the web app is wrapped for translation (`i18n` attribute or `$localize`). English is the only language.
- Colours come only from the tokens in `apps/web/src/styles/tokens.css`. No colour literals in components: a token test fails on any `#rgb`, `rgb(` or `hsl(` in another file under `apps/web/src`. Pages and controls use the shared classes in `src/styles.css` (`.page`, `.page-title`, `.page-lead`, `.focus-ring`) instead of copying those styles.
- The API sends `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`. The web app must work under it: no inline scripts and no inline event handlers (Angular's event bindings are neither), requests only to its own origin, photos from the identity provider through `img-src https:`, and Google reached by a top-level navigation. The Angular dev server does not send this header, so it is checked on the built app served by the API.
- Error bodies of wilco's own routes under `/api/v1`, of unknown paths under `/api` and `/mcp`, and of the Better Auth routes the allowlist closes are JSON of the form `{ statusCode, code, message }`, where `code` is a stable lower-case word that tests and the web app read. The Better Auth routes the allowlist lets through keep Better Auth's own error body, `{ code?, message }` with no `statusCode`: our own codes there (`domain_not_allowed`, `user_disabled`) are lower-case, Better Auth's are upper-case (`VALIDATION_ERROR`, `INVALID_ORIGIN`), and a 429 has no code. Nothing rewrites those bodies. No message contains a secret, a setting's value or an email address.
- Local ports: API 3000, web dev server 4200, PostgreSQL on host port 54320.

## Review Focus

Each line names a condition the spec implies and the tests that pin it.

1. A person is disabled and still holds a cookie, or signs in again. Their sessions end with the disable, the guard refuses them even if a session row survives, and both sign-in paths refuse them without creating or updating anything. (Task 8 `disables a person at once, and enabling brings them back`; Task 7 `stops a disabled person who still has a session`; Task 4 `turns away a disabled person and writes nothing to their account`; Task 5 `turns away a disabled person`)
2. An account from outside the allowed domains tries to get in with an address that merely ends with an allowed domain, with a look-alike domain, or with no hosted-domain claim at all. It is rejected, nothing is created, and the attempt is logged. (Task 4 the `hostedDomainAllowed` table and `turns away %s, and logs it without the address`; Task 5 `turns away %s and logs the domain only`)
3. The last Owner is demoted or disabled, including two Owners who demote each other in the same moment and an Owner whose only fellow Owner is disabled. The organisation always keeps one active Owner. (Task 8 `never leaves the organisation without an active Owner` and `holds when two Owners demote each other at the same moment`)
4. A signed-in person calls a Better Auth route that changes their own record (`/update-user`, `/change-email`, `/delete-user`, `/link-social`), or a later upgrade adds such a route. Every route outside the allowlist answers 404. (Task 4 `answers only the allowed routes, whatever an upgrade adds` and `gives a signed-in person no way to change their own record`)
5. A request forges its client address (`X-Forwarded-For`, `x-wilco-client-ip`, `x-request-id`) or changes data with no `Origin` or a foreign one. The logged address comes from the socket or a trusted proxy only, and the change is refused. (Task 3 `requestContext replaces what the client sent with what the server knows`; Task 4 `lets in an account from an allowed hosted domain`, `takes the client address from a trusted proxy only` and `checks the origin even under test`; Task 7 the `originAllowed` table; Task 8 `refuses a change that comes from another origin or from none`)

Also pinned, though outside the five: no setting's value in a start-up message (Task 1 `never prints the value of a variable`) and no email address in an audit entry (Tasks 4 and 5, the `not.toContain` assertions on the entry), and no Google token in the database (Task 4 `stores no Google token, on the first sign-in or a later one`).

## Decisions made in this plan

The decisions file leaves these open, or a hands-on check or a controller ruling settled them. Each is binding for the tasks below.

1. **Order.** Abilities (Task 6) come before the guard (Task 7), because the guard attaches the ability and `/me` returns its rules.
2. **Compose.** The new settings go into `docker-compose.yml` in Task 1, not in the last task, because the `app` service would not start without them.
3. **Google `hd` option.** The Google provider is configured without its own `hd` option. With it, Better Auth rejects a foreign or missing hosted domain before our rule runs, the browser lands on `error=unable_to_get_user_info`, and nothing is logged. Without it every domain decision goes through `hostedDomainAllowed`, lands on `domain_not_allowed` and is logged.
4. **Where sign-ins are logged.** Better Auth owns the session insert, so `sign_in`, `sign_in_rejected` and `sign_out` are written from its hooks right next to the event, not in one transaction with it. This is the only exception to "audit in the same transaction". The address, user agent and request id come from request headers that our first middleware overwrites.
5. **Membership runs before the session exists.** `MembershipService.ensure` is called from `databaseHooks.session.create.before`, after the disabled check, so a failure leaves no session without a role. The first binding is logged as `user_role_changed` with `from: null`, actor kind `system`.
6. **Actors nobody knows.** A rejected sign-in has `actor_kind = 'user'` and `actor_id` null. A disabled person's rejected sign-in names them in `target_id`.
7. **What is logged as denied.** A refusal for lack of permission (403) is logged with outcome `denied`, after the change's transaction has rolled back. A refusal that protects an invariant (409: last Owner, disabling oneself) and a request that changes nothing (the role is already that role) are not logged.
8. **Last Owner under concurrency.** Every role or disable change starts its transaction with `select id from organisation for no key update`, then checks, then writes. That lock makes these changes wait for each other, and unlike `for update` it does not block the foreign-key check that an `audit_log` insert on another connection makes on the organisation row.
9. **Guard order and answers.** No valid session, or a disabled person: 401 `unauthenticated`. A person with no organisation binding: 403 `no_organisation_role`. Then, for unsafe methods, the origin check: 403 `origin_not_allowed`.
10. **Database details.** `audit_log.ip` is `inet`, and `credential_id`, `target_id` and `request_id` are `uuid`. The application role loses `DELETE` on `"user"`. A check constraint limits the role of an organisation binding to `Owner`, `Admin`, `Member`. The start-up role guard also refuses a role that can update, delete or truncate `audit_log`, and skips that check while the table does not exist yet.
11. **Settings.** `WILCO_BASE_URL` must be `https` when `NODE_ENV=production`. `BETTER_AUTH_SECRET` may not be Better Auth's public default, whatever its length. `TRUSTED_PROXIES` is a hop count or a list of `loopback`, `linklocal`, `uniquelocal`, addresses and CIDR ranges. Rules that span variables are checked on the raw environment after the schema has parsed, whatever its result, so that all problems appear together.
12. **Rate limit.** Better Auth's limiter is on unless `NODE_ENV=test`. The development sign-in keeps the general limit (100 per 10 s), because browser tests will use it from milestone 3. The one test of the limiter keeps the application under `NODE_ENV=test` and replaces only the Better Auth instance with one built as outside tests.
13. **Session length.** The session cookie lives 604800 s (observed). The guard reads the session through `auth.api.getSession` and forwards no renewed cookie, so a person signs in again at the latest seven days after their last sign-in. That consequence was not measured. Sliding renewal is left for a later milestone. As changed for 0.1.1 (2026-12-09): measured, the row's end moved on each day's use but the browser dropped the cookie seven days after the sign-in, so everyone was signed out on day 7 however much they used wilco. The guard now reads the session with `returnHeaders` and forwards the renewed `Set-Cookie`, and `auth.ts` states `expiresIn` 7 days and `updateAge` 1 day: a session in use lives on to the 30-day cap, one not used for seven days ends (`test/session-life.e2e-spec.ts`).
14. **No Google token is stored.** wilco never uses Google's access, refresh or id token after sign-in, so the account hooks null all three before they are written. `encryptOAuthTokens` stays on as a second line: on its own it leaves `id_token` readable, with the person's address in it.
15. **Error bodies.** The `{ statusCode, code, message }` shape binds our own routes and the closed Better Auth routes. Better Auth's open routes keep its own shape, and the web sign-in code reads `code` from that.
16. **Contracts.** `zod/mini` only. `ZodPipe` in the API accepts classic and mini schemas. Timestamps are `toISOString()` strings.
17. **Faces.** The four approved people drawings, numbered in mockup order: 1 Anna, 2 Piotr, 3 Jan, 4 Tom. The mockup's customer drawing is reserved for customers in phase 4 and is not used. Drawing 3 has no shade colour, so there is no `--face-3-shade`. The face is picked by FNV-1a over the user id, modulo 4. A photo wins over a drawing. The `avatar` column travels in the contract but nothing reads it until a person can pick a face.
18. **User menu.** Built on `@angular/cdk/menu`. The theme options are `menuitemradio` items inside the menu, and the radio group leaves the top bar. A person who is not signed in has no theme control and follows the system or their stored choice. `@angular/forms` 22.3.0 is pinned next to the CDK because the CDK requires it as a peer; no file imports it.
19. **Web data.** `SessionClient` talks to the API with `fetch` and parses with the contract schemas. `SessionStore` holds the signals. Its first load is started, not awaited, by the app initializer, and the route guards wait for that same load. The wildcard not-found route stays last and has no guard. The rules are kept as data: nothing in this milestone evaluates them in the browser.
20. **People list.** `GET /users` returns internal people sorted by name, with no pagination yet. The people screen in milestone 6 adds the cursor.
21. **Sign-in page.** Any `error` value other than the two named ones shows "Sign-in failed. Try again."
22. **Closed Better Auth routes** answer with the same JSON 404 as every other unmatched request: `{ statusCode: 404, code: 'not_found', message: 'Not found' }`. The Google routes are closed too when Google is not configured.
23. **No new Nest module classes.** The providers and controllers of this milestone are registered directly in `AppModule`. Routing does not force this any more, since module order stopped mattering with milestone 1's final handler. It is kept for simplicity: four providers and two controllers do not need modules of their own.

## File Structure

```
docker-compose.yml                       (changed) settings for the app service
scripts/smoke.sh                         (changed) signs in and reads /me
scripts/tokens.test.mjs                  (changed) face tokens match the mockups
README.md                                (changed) "Sign-in" section
docs/superpowers/specs/2026-11-19-wilco-design.md   (changed) sections 9 and 19
packages/contracts/
  src/access.ts                          role, sign-in methods, me, people list, role change
  src/index.ts                           (changed)
apps/api/
  src/config/config.ts                   (changed) the sign-in settings
  src/app.ts                             (changed) configureApp: trust proxy, request context, Better Auth mount
  src/app.module.ts                      (changed) new providers and controllers
  src/db/migrations/0002_auth.ts         Better Auth tables, role_binding, audit_log and its guard
  src/db/migrations/index.ts             (changed)
  src/db/db.types.ts                     (regenerated)
  src/db/organisation.ts                 organisationId
  src/db/role-guard.ts                   (changed) also refuses a role that can change audit_log
  src/access/caller.ts                   RequestOrigin, Caller
  src/access/ability.ts                  defineAbilityFor
  src/access/auth.guard.ts               AuthGuard, Public, CurrentCaller, CurrentAbility, originAllowed
  src/access/session.controller.ts       GET /me, GET /auth/methods
  src/http/request-context.ts            requestContext middleware, originOf
  src/http/zod.pipe.ts (+ .spec.ts)      ZodPipe, for classic and mini schemas
  src/audit/audit-log.service.ts         AuditLogService
  src/auth/auth.ts                       createAuth: the Better Auth instance, allowlist, hooks
  src/auth/domain-rule.ts                hostedDomainAllowed
  src/auth/dev-sign-in.ts                the development sign-in plugin
  src/people/membership.service.ts       roles, disabling, the last-Owner rule
  src/people/users.controller.ts         /users
  src/health/health.controller.ts        (changed) public
  test/support/env.ts                    testEnv, startApp
  test/support/db.ts                     (changed) freshDatabase, rows, one, auditRows
  test/support/auth.ts                   cookieOf, googleSignIn, signInAs
  test/*.e2e-spec.ts
apps/web/
  src/styles/tokens.css                  (changed) face tokens
  src/app/app.config.ts (+ .spec.ts)     (changed) starts the session load
  src/app/app.routes.ts                  (changed) guards, /sign-in, not-found stays last
  src/app/session/session.client.ts
  src/app/session/session.store.ts
  src/app/session/session.guards.ts
  src/app/session/testing.ts             the person used by the web specs
  src/app/sign-in/sign-in-page.ts (+ .html, .spec.ts)
  src/app/people/face-index.ts
  src/app/people/face.ts (+ .html, .spec.ts)
  src/app/shell/user-menu.ts (+ .html, .spec.ts)
  src/app/shell/top-bar.ts (+ .html, .spec.ts)   (changed) user menu instead of the theme control
```

---

## Tasks

The order follows what each piece needs: settings first because everything reads them, then the tables, then the two things every later write uses (request context and the audit log), then Better Auth, then the pieces that hang on a session (membership, abilities, guard, people), then the web app, then the checks that prove the whole.

Test listings leave out their import lines: every name they use is in the task's Interfaces block, or comes from `vitest`, `supertest` (`request`), `kysely` (`sql`) or the framework under test.

### Task 0: Carry-over from the milestone 1 review

The re-review of milestone 1's last fix wave left one Important finding and a few small ones. They are fixed here, before anything in this milestone builds on them.

**Files:**
- Modify: `apps/api/src/app.ts`, `apps/api/src/main.ts` (only if `finishApp` changes its call), `apps/api/src/web/static-web.module.ts`, `apps/api/test/routing.e2e-spec.ts`, `apps/api/test/main.e2e-spec.ts`, `apps/api/vitest.config.e2e.ts`, `.gitignore`, `docs/superpowers/specs/2026-11-19-wilco-design.md`, `docs/superpowers/plans/2026-11-19-wilco-m1-skeleton.md`
- Test: `apps/api/test/routing.e2e-spec.ts`, `apps/api/test/main.e2e-spec.ts`

**Interfaces:**
- Produces: the error-body rule every later task relies on. An exception whose response is an object with a string `code` keeps its own `statusCode`, `code` and `message`. Nest's own "no such route" 404 and any other unmatched request answer `{ "statusCode": 404, "code": "not_found", "message": "Not found" }`. Requests rejected before routing answer `{ "statusCode": 400, "code": "bad_request", "message": "Bad request" }` (malformed JSON or URL) and `{ "statusCode": 413, "code": "payload_too_large", "message": "Payload too large" }`.
- Produces: `finishApp(app: INestApplication): Promise<void>` exported from `apps/api/src/app.ts`. It awaits `app.init()` and then registers the final JSON 404 handler. `createApp` calls it, and any test that composes its own module with `configureApp` calls it too. A comment says that middleware added after `finishApp` never runs.

- [ ] **Step 1: Write the failing tests**

In `apps/api/test/routing.e2e-spec.ts`, using the file's existing test module with its own controller: add a route that throws `new NotFoundException({ statusCode: 404, code: 'thing_not_found', message: 'No such thing' })` and assert the client receives exactly that body; add a route that throws `new HttpException('gone', 404)` and assert the body is `{ statusCode: 404, code: 'not_found', message: 'Not found' }`; assert that a path outside `/api/v1` that nothing matches answers the JSON 404 on the app the test composed itself (it calls `finishApp`); assert the 400 body for a request with malformed JSON to an existing POST route and the 413 body for an oversized one.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/api test:e2e`
Expected: FAIL, the deliberate 404 comes back with the generic body, and the composed app answers HTML.

- [ ] **Step 3: Implement**

Replace `NotFoundFilter` with one global filter for `HttpException` that applies the rule in the Interfaces block (pass through a response object that carries a string `code`, otherwise map by status: 404 `not_found`, 400 `bad_request`, 413 `payload_too_large`, 401 `unauthenticated`, 403 `forbidden`, any other status its lower-case reason phrase with underscores). It never includes a stack or the exception's internal message for 5xx. Add `finishApp` and use it in `createApp`.

In `apps/api/src/web/static-web.module.ts`, narrow the immutable-cache rule to the files Angular's build emits (content-hashed files at the root of the build output and under `media/`) and leave a comment naming the rule.

In `apps/api/test/main.e2e-spec.ts`: fail with a clear message when `dist/main.js` is missing or older than the newest file under `src`; give every spawned process an explicit spare `PORT`; make the kill timer shorter than the test timeout, and set `testTimeout` in `apps/api/vitest.config.e2e.ts` to a value that fits (20 seconds).

`.gitignore`: keep `.env.*` ignored but allow `.env.example` (`!.env.example`).

- [ ] **Step 4: Correct two sentences in the documents**

Spec section 14, Logs: "Application logs are structured JSON, errors on standard error and the rest on standard output. A refusal to start ends with one plain line on standard error. Request logs are not written yet." Milestone 1 plan, "As built": the in-process e2e tests pass `NODE_ENV: 'test'` (the test that spawns `dist/main.js` does not), and one line for the settings rules (an empty value counts as unset; `WEB_DIST` must contain `index.html`). Spec section 6, API: one sentence stating the error-body rule above.

- [ ] **Step 5: Run the checks**

Run: `pnpm --filter @wilco/api build && pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api lint && pnpm --filter @wilco/api typecheck && pnpm run format:check`
Expected: all pass.

- [ ] **Step 6: Checkpoint**

Files: the ones listed above. Suggested message: `fix(api): keep deliberate error bodies and finish the app in one place`.

---

### Task 1: Settings

**Files:**
- Create: `apps/api/test/support/env.ts`
- Modify: `apps/api/src/config/config.ts`, `apps/api/src/config/config.spec.ts`, every file under `apps/api/test/` that builds a config from a literal environment or starts `dist/main.js` with one (find them with `grep -rln "loadConfig(\|dist/main" apps/api/test`), `docker-compose.yml` (environment of the `app` service)

**Interfaces:**
- Consumes: `loadConfig`, `ConfigError`, `Config`, `createApp`, `TEST_APP_URL` from milestone 1.
- Produces: `Config` gains

```ts
baseUrl: string;                              // WILCO_BASE_URL, stored as its origin (no trailing slash)
authSecret: string;                           // BETTER_AUTH_SECRET
allowedEmailDomains: string[];                // ALLOWED_EMAIL_DOMAINS, trimmed, lower-cased
ownerEmail: string;                           // OWNER_EMAIL, lower-cased
google: { clientId: string; clientSecret: string } | undefined; // GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET
devSignIn: boolean;                           // DEV_SIGN_IN, default false
trustedProxies: false | number | string[];    // TRUSTED_PROXIES, the value for Express `trust proxy`
```
- Produces in `apps/api/test/support/env.ts`: `TEST_ORIGIN = 'http://localhost:3000'`; `testEnv(overrides?: NodeJS.ProcessEnv): NodeJS.ProcessEnv`, which returns `NODE_ENV: 'test'`, `DATABASE_URL: TEST_APP_URL`, `WILCO_BASE_URL: TEST_ORIGIN`, `BETTER_AUTH_SECRET: 'test-only-secret-test-only-secret-0001'`, `ALLOWED_EMAIL_DOMAINS: 'example.com,example.org'`, `OWNER_EMAIL: 'anna@example.com'`, `DEV_SIGN_IN: 'true'`, `GOOGLE_CLIENT_ID: 'test-client-id'`, `GOOGLE_CLIENT_SECRET: 'test-client-secret'`, then the overrides (an override of `undefined` removes a setting); and `startApp(overrides?: NodeJS.ProcessEnv): Promise<INestApplication>`, which is `createApp(loadConfig(testEnv(overrides)))` followed by `await app.listen(0)`, so that requests sent at the same moment share one listening server.

Rules, one error line per variable, all problems reported together, values never printed. An empty value counts as unset for every variable, as milestone 1 does for the others, and milestone 1's rules for `MIGRATION_DATABASE_URL` and `WEB_DIST` stay as they are:

| Variable | Rule |
|---|---|
| `WILCO_BASE_URL` | required; parses as a URL with protocol `http:` or `https:`, no user or password, no query, no fragment, path empty or `/`; `https:` when `NODE_ENV=production` |
| `BETTER_AUTH_SECRET` | required; at least 32 characters; not `better-auth-secret-12345678901234567890` |
| `ALLOWED_EMAIL_DOMAINS` | required; comma-separated; at least one entry after trimming; every entry looks like a domain (letters, digits, hyphens and at least one dot) |
| `OWNER_EMAIL` | required; an email address whose domain is in the allowed list |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | both or neither; when one is missing the error names the missing one |
| `DEV_SIGN_IN` | `true` or `false`; `true` is an error when `NODE_ENV=production` |
| `TRUSTED_PROXIES` | absent means `false`; a non-negative integer becomes a number; otherwise a comma-separated list whose entries are `loopback`, `linklocal`, `uniquelocal`, an IP address, or an address with a prefix length valid for its family |
| (both methods off) | an error on `DEV_SIGN_IN` that contains the words `sign-in method` |

- [ ] **Step 1: Write the failing tests**

In `config.spec.ts` replace `valid` and the two tests `applies defaults` and `never prints the value of a variable` with the versions below, keep the other milestone 1 tests, and add the rest:

```ts
const valid = {
  DATABASE_URL: 'postgres://wilco_app:secret@localhost:54320/wilco',
  WILCO_BASE_URL: 'http://localhost:3000/',
  BETTER_AUTH_SECRET: 'fleet-test-secret-fleet-test-secret-01',
  ALLOWED_EMAIL_DOMAINS: 'Example.com, example.org',
  OWNER_EMAIL: 'Anna@Example.com',
  DEV_SIGN_IN: 'true',
};
const production = { ...valid, NODE_ENV: 'production', WILCO_BASE_URL: 'https://wilco.example.com', DEV_SIGN_IN: 'false', GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret' };
const failure = (env: NodeJS.ProcessEnv): string => {
  try {
    loadConfig(env);
    return '';
  } catch (error) {
    return (error as Error).message;
  }
};

it('applies defaults', () => {
  expect(loadConfig(valid)).toEqual({
    databaseUrl: valid.DATABASE_URL, port: 3000, nodeEnv: 'development', webDist: undefined,
    baseUrl: 'http://localhost:3000', authSecret: valid.BETTER_AUTH_SECRET, allowedEmailDomains: ['example.com', 'example.org'],
    ownerEmail: 'anna@example.com', google: undefined, devSignIn: true, trustedProxies: false,
  });
});
it('names every missing sign-in setting at once', () => {
  const message = failure({ DATABASE_URL: valid.DATABASE_URL });
  for (const name of ['WILCO_BASE_URL', 'BETTER_AUTH_SECRET', 'ALLOWED_EMAIL_DOMAINS', 'OWNER_EMAIL']) expect(message).toContain(name);
});
it.each<[name: string, values: string[]]>([
  ['WILCO_BASE_URL', ['localhost:3000', 'ftp://localhost', 'http://localhost:3000/wilco', 'http://localhost:3000/?a=1', 'http://anna:pw@localhost:3000']],
  ['BETTER_AUTH_SECRET', ['too-short', 'better-auth-secret-12345678901234567890']],
  ['ALLOWED_EMAIL_DOMAINS', [' , ', 'example.com,not a domain', 'localhost']],
  ['OWNER_EMAIL', ['anna', 'anna@example.net', 'anna@example.com.example.net']],
  ['DEV_SIGN_IN', ['yes']],
  ['TRUSTED_PROXIES', ['true', 'everyone', '10.0.0.0/99', '-1']],
])('rejects bad values of %s', (name, values) => {
  for (const value of values) expect(failure({ ...valid, [name]: value }), value).toContain(name);
});
it('wants https and no development sign-in in production', () => {
  expect(loadConfig(production).baseUrl).toBe('https://wilco.example.com');
  expect(failure({ ...production, WILCO_BASE_URL: 'http://wilco.example.com' })).toContain('WILCO_BASE_URL');
  const message = failure({ ...production, DEV_SIGN_IN: 'true' });
  expect(message).toContain('DEV_SIGN_IN');
  expect(message).toContain('production');
});
it('takes Google credentials as a pair, and refuses to start with no sign-in method', () => {
  expect(failure({ ...valid, GOOGLE_CLIENT_ID: 'id' })).toContain('GOOGLE_CLIENT_SECRET');
  expect(failure({ ...valid, GOOGLE_CLIENT_SECRET: 'secret' })).toContain('GOOGLE_CLIENT_ID');
  expect(loadConfig(production).google).toEqual({ clientId: 'id', clientSecret: 'secret' });
  expect(failure({ ...valid, DEV_SIGN_IN: 'false' })).toContain('sign-in method');
});
it('reads the trusted proxies as Express wants them', () => {
  expect(loadConfig({ ...valid, TRUSTED_PROXIES: '1' }).trustedProxies).toBe(1);
  expect(loadConfig({ ...valid, TRUSTED_PROXIES: 'loopback, 10.0.0.0/8, 2001:db8::/32' }).trustedProxies).toEqual(['loopback', '10.0.0.0/8', '2001:db8::/32']);
});
it('treats an empty value as unset', () => {
  const config = loadConfig({ ...valid, GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', TRUSTED_PROXIES: '' });
  expect([config.google, config.trustedProxies]).toEqual([undefined, false]);
  expect(failure({ ...valid, DEV_SIGN_IN: '' })).toContain('sign-in method');
  expect(failure({ ...valid, WILCO_BASE_URL: '' })).toContain('WILCO_BASE_URL');
});
it('never prints the value of a variable', () => {
  const message = failure({ ...valid, BETTER_AUTH_SECRET: 'hunter2hunter2', OWNER_EMAIL: 'tom@example.net', GOOGLE_CLIENT_SECRET: 'google-secret-value', WILCO_BASE_URL: 'http://anna:pw@localhost:3000' });
  for (const value of ['hunter2', 'tom@example.net', 'google-secret-value', 'anna:pw']) expect(message).not.toContain(value);
});
```

In the milestone 1 e2e specs, every environment now starts from `testEnv`. Replace `createApp(loadConfig({ DATABASE_URL: ..., NODE_ENV: 'test' }))` followed by `init()` or `listen()` with `startApp()` (and `startApp({ WEB_DIST })` in `static-web.e2e-spec.ts`). Where a spec needs the application before it starts, or expects the start to fail (the role guard test with the migration role's URL), use `createApp(loadConfig(testEnv({ DATABASE_URL: ... })))`. Where a spec starts `dist/main.js` as a child process, give it `testEnv({ ... })` as its environment. Their assertions do not change.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e`
Expected: FAIL. `applies defaults` lacks the new fields, and `./support/env.js` does not exist.

- [ ] **Step 3: Extend `loadConfig` and write `test/support/env.ts`**

Keep the one zod object for the rules that look at one variable, and the one-line-per-variable message from milestone 1. Do not put the rules that span variables into `.refine` or `.superRefine` on that object: zod 4 skips an object-level check as soon as one field has a problem, and the message would then miss lines. Check them in `loadConfig` on the raw `env` strings after `schema.safeParse`, whatever its result: `NODE_ENV=production` with `DEV_SIGN_IN=true`; `NODE_ENV=production` with a base URL that is not `https:`; exactly one of the two Google variables set; no sign-in method; the domain of `OWNER_EMAIL` not in the trimmed, lower-cased list. Add each result to the same map of lines under the variable the table names, only when that variable has no line yet, and throw when the map is not empty. Use `node:net` for the address checks. Add nothing to `main.ts`.

- [ ] **Step 4: Give the compose `app` service its settings**

Add to its `environment`: `NODE_ENV: development`, `WILCO_BASE_URL: http://localhost:3000`, `BETTER_AUTH_SECRET: dev-only-secret-change-me-dev-only-secret`, `ALLOWED_EMAIL_DOMAINS: example.com`, `OWNER_EMAIL: anna@example.com`, `DEV_SIGN_IN: 'true'`. If the image sets `NODE_ENV=production`, the compose value overrides it: this file is the development setup.

- [ ] **Step 5: Run the tests**

Run: `pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api lint && pnpm --filter @wilco/api typecheck`
Expected: all pass.

- [ ] **Step 6: Check the start-up failure and the stack by hand**

Run: `pnpm --filter @wilco/api build && (cd apps/api && env -i PATH="$PATH" DATABASE_URL=postgres://wilco_app:wilco_app@localhost:54320/wilco NODE_ENV=production DEV_SIGN_IN=true BETTER_AUTH_SECRET=hunter2 node dist/main.js; echo "exit=$?")`
Expected: lines naming `WILCO_BASE_URL`, `BETTER_AUTH_SECRET`, `ALLOWED_EMAIL_DOMAINS`, `OWNER_EMAIL` and `DEV_SIGN_IN`, none containing `hunter2`, then `exit=1`.
Run: `./scripts/smoke.sh`
Expected: `smoke ok`.

- [ ] **Step 7: Checkpoint**

Files: `apps/api/src/config/**`, `apps/api/test/**`, `docker-compose.yml`. Suggested message: `feat(api): add sign-in settings`.

---

### Task 2: Migration `0002_auth` and the append-only guard

**Files:**
- Create: `apps/api/src/db/migrations/0002_auth.ts`
- Modify: `apps/api/src/db/migrations/index.ts`, `apps/api/src/db/role-guard.ts`, `apps/api/src/db/db.types.ts` (regenerated), `apps/api/test/support/db.ts`, `apps/api/test/migrate.e2e-spec.ts`
- Test: `apps/api/test/auth-schema.e2e-spec.ts`, `apps/api/test/role-guard.e2e-spec.ts` (added to)

**Interfaces:**
- Consumes: `migrations(appRole)` and the ordered list of names next to it, `migrateToLatest`, `migrationNames`, `assertApplicationRole`, `RoleGuardError`, `resetTestDatabase`, `connect`, `TEST_MIGRATION_URL`, `TEST_APP_URL`.
- Produces: `auth(appRole: string): Migration`, registered as `0002_auth`.
- Produces: `assertApplicationRole` also throws `RoleGuardError` with the message `DATABASE_URL must use the application role, not a role that can change audit_log.` when the table `audit_log` exists and the current role has `UPDATE`, `DELETE` or `TRUNCATE` on it.
- Produces tables `"user"`, `session`, `account`, `verification`, `role_binding`, `audit_log`, the function `reject_history_change()`, and one `organisation` row named `wilco`.
- Produces in `apps/api/test/support/db.ts`: `freshDatabase(): Promise<void>` (`resetTestDatabase` then `migrateToLatest(TEST_MIGRATION_URL)`); `rows<T>(query: RawBuilder<T>, url = TEST_MIGRATION_URL): Promise<T[]>` (runs one statement on a new connection and closes it); `one<T>(query: RawBuilder<T>, url = TEST_MIGRATION_URL): Promise<T>` (the same, and throws unless exactly one row comes back).

- [ ] **Step 1: Write the failing tests**

```ts
// apps/api/test/auth-schema.e2e-spec.ts
const asApp = <T>(query: RawBuilder<T>) => rows(query, TEST_APP_URL);
const bind = (principalType: string, scopeType: string, role: string) => sql`
  insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role)
  select o.id, ${principalType}::text, u.id, ${scopeType}::text, o.id, ${role}::text from organisation o, "user" u where u.email = 'anna@example.com'`;
const entry = (outcome: string) => sql`insert into audit_log (org_id, actor_kind, via, action, outcome) select id, 'system', 'web', 'sign_in', ${outcome}::text from organisation`;

describe('0002_auth', () => {
  beforeAll(freshDatabase);
  it('runs after the baseline and seeds the one organisation', async () => {
    expect(migrationNames().slice(0, 2)).toEqual(['0001_baseline', '0002_auth']);
    expect(await rows(sql`select name from organisation`)).toEqual([{ name: 'wilco' }]);
  });
  it('lets the application role create a person with a uuidv7 id, and never delete one', async () => {
    const user = await one(sql<{ id: string; kind: string; disabled_at: Date | null }>`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id, kind, disabled_at`, TEST_APP_URL);
    expect(user.id[14]).toBe('7');
    expect(user).toMatchObject({ kind: 'internal', disabled_at: null });
    await expect(asApp(sql`delete from "user"`)).rejects.toMatchObject({ code: '42501' });
  });
  it('keeps people and bindings within their rules', async () => {
    await asApp(bind('user', 'organisation', 'Member'));
    await expect(asApp(bind('user', 'organisation', 'Member'))).rejects.toMatchObject({ code: '23505' });
    const invalid = [bind('group', 'organisation', 'Member'), bind('user', 'team', 'Member'), bind('user', 'organisation', 'Boss'), sql`insert into "user" (name, email, kind) values ('Tom R.', 'tom@example.com', 'robot')`];
    for (const statement of invalid) await expect(asApp(statement)).rejects.toMatchObject({ code: '23514' });
  });
});

describe('audit_log is append-only', () => {
  const changes = [
    ['update', sql`update audit_log set action = 'edited'`],
    ['delete', sql`delete from audit_log`],
    ['truncate', sql`truncate audit_log`],
  ] as const;
  beforeAll(async () => {
    await freshDatabase();
    await asApp(entry('success'));
  });
  it.each(changes)('the application role has no right to %s', async (_label, statement) => {
    await expect(asApp(statement)).rejects.toMatchObject({ code: '42501' });
  });
  it.each(changes)('the trigger stops the owner of the table on %s', async (_label, statement) => {
    await expect(rows(statement)).rejects.toThrow('audit_log is append-only');
  });
  it('still holds the entry, numbered by the database, and takes no outcome outside the spec', async () => {
    expect(await rows(sql`select id::int, action, details from audit_log`)).toEqual([{ id: 1, action: 'sign_in', details: {} }]);
    await expect(asApp(entry('maybe'))).rejects.toMatchObject({ code: '23514' });
  });
});
```

```ts
// apps/api/test/role-guard.e2e-spec.ts: add
describe('assertApplicationRole and the audit log', () => {
  const check = async () => {
    const db = connect(TEST_APP_URL);
    try {
      await assertApplicationRole(db);
    } finally {
      await db.destroy();
    }
  };
  it('passes before the table exists and after a correct migration', async () => {
    await resetTestDatabase();
    await expect(check()).resolves.toBeUndefined();
    await migrateToLatest(TEST_MIGRATION_URL);
    await expect(check()).resolves.toBeUndefined();
  });
  it.each(['update', 'delete', 'truncate'])('refuses a role that may %s audit_log', async (privilege) => {
    await freshDatabase();
    await rows(sql`grant ${sql.raw(privilege)} on audit_log to wilco_app`);
    await expect(check()).rejects.toThrow(RoleGuardError);
    await expect(check()).rejects.toThrow('audit_log');
  });
});
```

In `migrate.e2e-spec.ts`, the test `reads and writes working tables` now finds the seeded organisation too: change its query to `select name from organisation where name = 'Fleet'`.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/api test:e2e`
Expected: FAIL. `freshDatabase` is not exported.

- [ ] **Step 3: Write `0002_auth.ts`, register it, extend the role guard, add the three test helpers**

The migration runs these, in this order, with the application role passed through `sql.ref` as in the baseline:

1. The four Better Auth tables and their three indexes, copied unchanged from section 2 ("Tables (hand-written migration)") of `.superpowers/research/m2/auth-snippets.md`. That DDL is the one Better Auth's schema check accepted in the spike: do not rename or drop a column.
2. The tables below.
3. The guard below.
4. `revoke delete on "user" from <application role>`.
5. `insert into organisation (name) select 'wilco' where not exists (select 1 from organisation)`.

```sql
create table role_binding (
  id uuid primary key default uuidv7(),
  org_id uuid not null references organisation(id),
  principal_type text not null check (principal_type = 'user'),
  principal_id uuid not null,
  scope_type text not null check (scope_type in ('organisation', 'project')),
  scope_id uuid not null,
  role text not null,
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (principal_type, principal_id, scope_type, scope_id),
  check (scope_type <> 'organisation' or role in ('Owner', 'Admin', 'Member'))
);

create table audit_log (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  org_id uuid not null references organisation(id),
  actor_id uuid references "user"(id),
  actor_kind text not null check (actor_kind in ('user', 'automation', 'system')),
  via text not null check (via in ('web', 'api', 'mcp', 'email', 'form', 'automation', 'import')),
  credential_kind text check (credential_kind in ('session', 'token')),
  credential_id uuid,
  ip inet,
  user_agent text,
  action text not null,
  target_type text,
  target_id uuid,
  outcome text not null check (outcome in ('success', 'denied', 'failed')),
  request_id uuid,
  details jsonb not null default '{}'
);

create function reject_history_change() returns trigger language plpgsql as $$
begin
  raise exception '% is append-only', tg_table_name;
end $$;

create trigger audit_log_no_change before update or delete on audit_log
  for each row execute function reject_history_change();
create trigger audit_log_no_truncate before truncate on audit_log
  for each statement execute function reject_history_change();

revoke update, delete, truncate on audit_log from <application role>;
```

`reject_history_change()` is written once so that `issue_event` reuses it in milestone 3. No foreign key in `audit_log` cascades, and `credential_id` has none at all, because sessions are deleted.

Register the migration in `migrations/index.ts` together with its name in the ordered list of names that file exports, which is what `migrationNames()` reads.

In `role-guard.ts`, add the `audit_log` check to `assertApplicationRole`: when `to_regclass('public.audit_log')` is not null and `has_table_privilege(current_user, 'audit_log', ...)` is true for `UPDATE`, `DELETE` or `TRUNCATE`, throw the `RoleGuardError` of the Interfaces block. While the table does not exist the check is skipped, because an API on a database that still waits for migrations must start and report `pending` on `/readyz`. `DbModule` runs the guard at `app.init()`, so a wrong `APP_DB_ROLE` or a forgotten `REVOKE` now stops the API at start-up. `main.ts` already prints a `RoleGuardError` as it is.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test:e2e`
Expected: all pass, the milestone 1 files included.

- [ ] **Step 5: Regenerate the types**

Run: `MIGRATION_DATABASE_URL=postgres://wilco_migrator:wilco_migrator@localhost:54320/wilco pnpm --filter @wilco/api migrate && DATABASE_URL=postgres://wilco_migrator:wilco_migrator@localhost:54320/wilco pnpm --filter @wilco/api db:types && DATABASE_URL=postgres://wilco_migrator:wilco_migrator@localhost:54320/wilco pnpm --filter @wilco/api db:types:verify; echo "exit=$?"`
Expected: `applied 0002_auth`, then `exit=0`, and `db.types.ts` declares `User`, `Session`, `Account`, `Verification`, `RoleBinding` and `AuditLog`. Then `pnpm --filter @wilco/api typecheck` passes.

- [ ] **Step 6: Checkpoint**

Files: `apps/api/src/db/**`, `apps/api/test/**`. Suggested message: `feat(api): add sign-in tables, role bindings and the append-only audit log`.

---

### Task 3: Request context and the audit log service

**Files:**
- Create: `apps/api/src/access/caller.ts`, `apps/api/src/http/request-context.ts`, `apps/api/src/audit/audit-log.service.ts`, `apps/api/src/db/organisation.ts`
- Modify: `apps/api/src/app.ts`, `apps/api/src/app.module.ts`, `apps/api/test/support/db.ts`
- Test: `apps/api/src/http/request-context.spec.ts`, `apps/api/test/audit-log.e2e-spec.ts`

**Interfaces:**
- Consumes: `KYSELY`, `DB`, `Config.trustedProxies`, `createDb`, `startApp`, `freshDatabase`, `rows`, `one`, `TEST_APP_URL`.
- Produces in `access/caller.ts`:

```ts
export type RequestOrigin = { via: 'web'; ip: string | null; userAgent: string | null; requestId: string };
export type Caller = RequestOrigin & { userId: string; credential: { kind: 'session'; id: string } };
```
Tokens and the other channels widen `via` and `credential.kind` in milestone 5.
- Produces in `http/request-context.ts`: `requestContext(req: { ip?: string | undefined; headers: IncomingHttpHeaders }, res: { setHeader(name: string, value: string): unknown }, next: () => void): void` (typed by shape with `IncomingHttpHeaders` from `node:http`, so it needs no Express type package) and `originOf(headers: Headers | undefined): RequestOrigin`, which keeps at most the first 512 characters of the user agent.
- Produces in `audit/audit-log.service.ts`:

```ts
export type AuditAction = 'sign_in' | 'sign_in_rejected' | 'sign_out' | 'user_role_changed' | 'user_disabled' | 'user_enabled';
export type AuditEntry = {
  action: AuditAction;
  outcome: 'success' | 'denied' | 'failed';
  actor: { kind: 'user' | 'system'; userId: string | null; credential: Caller['credential'] | null };
  origin: RequestOrigin;
  target?: { type: 'user'; id: string };
  details?: Record<string, unknown>;
};
export function byCaller(caller: Caller): Pick<AuditEntry, 'actor' | 'origin'>;
@Injectable() export class AuditLogService {
  constructor(@Inject(KYSELY) db: Kysely<DB>);
  record(entry: AuditEntry, executor?: Kysely<DB>): Promise<void>; // executor is a transaction when the caller has one
}
```
- Produces in `db/organisation.ts`: `organisationId(db: Kysely<DB>): Promise<string>`, the id of the single organisation; it throws `Error('There is no organisation row. Run the migrate command.')` when there is none. It keeps no cache, so nothing reads the database when the application starts.
- Produces in `test/support/db.ts`: `auditRows(action?: string): Promise<Selectable<DB['audit_log']>[]>`, all entries (or those with that action) ordered by `id`.
- Produces: every response carries `x-request-id`, and Express `trust proxy` is set from `config.trustedProxies`.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/api/src/http/request-context.spec.ts
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

it('requestContext replaces what the client sent with what the server knows', () => {
  const req = { ip: '203.0.113.9' as string | undefined, headers: { 'x-wilco-client-ip': '198.51.100.7', 'x-request-id': 'from-client' } as Record<string, string> };
  const res = { setHeader: vi.fn() };
  const next = vi.fn();
  requestContext(req as never, res as never, next);
  expect(req.headers['x-wilco-client-ip']).toBe('203.0.113.9');
  expect(req.headers['x-request-id']).toMatch(UUID);
  expect(res.setHeader).toHaveBeenCalledWith('x-request-id', req.headers['x-request-id']);
  expect(next).toHaveBeenCalledOnce();
  req.ip = undefined;
  requestContext(req as never, res as never, next);
  expect(req.headers['x-wilco-client-ip']).toBe('');
});
it('originOf reads the address, the user agent and the request id, and copes without them', () => {
  const requestId = '019aa0c0-0000-7000-8000-0000000000c0';
  const headers = new Headers({ 'x-wilco-client-ip': '203.0.113.9', 'user-agent': 'Fleet/1.0', 'x-request-id': requestId });
  expect(originOf(headers)).toEqual({ via: 'web', ip: '203.0.113.9', userAgent: 'Fleet/1.0', requestId });
  for (const missing of [undefined, new Headers({ 'x-wilco-client-ip': '', 'x-request-id': 'from-client' })]) {
    const origin = originOf(missing);
    expect(origin).toMatchObject({ via: 'web', ip: null, userAgent: null });
    expect(origin.requestId).toMatch(UUID); // a request id that is not a uuid is replaced
  }
  expect(originOf(new Headers({ 'user-agent': 'a'.repeat(2000) })).userAgent).toHaveLength(512);
});
```

```ts
// apps/api/test/audit-log.e2e-spec.ts
const origin = { via: 'web', ip: '203.0.113.9', userAgent: 'Fleet/1.0', requestId: '019aa0c0-0000-7000-8000-0000000000c0' } as const;

describe('AuditLogService', () => {
  let db: Kysely<DB>;
  let audit: AuditLogService;
  let caller: Caller;

  beforeAll(async () => {
    await freshDatabase();
    db = createDb<DB>(TEST_APP_URL);
    audit = new AuditLogService(db);
    const anna = await one(sql<{ id: string }>`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id`);
    caller = { ...origin, userId: anna.id, credential: { kind: 'session', id: '019aa0c0-0000-7000-8000-0000000000b0' } };
  });
  afterAll(() => db.destroy());
  it('writes who, how, from where and what', async () => {
    await audit.record({ ...byCaller(caller), action: 'user_disabled', outcome: 'success', target: { type: 'user', id: caller.userId }, details: { project: 'Fleet' } });
    const organisation = await one(sql<{ id: string }>`select id from organisation`);
    const [entry] = await auditRows('user_disabled');
    expect(entry).toMatchObject({ org_id: organisation.id, actor_id: caller.userId, actor_kind: 'user', via: 'web', credential_kind: 'session', credential_id: caller.credential.id, ip: '203.0.113.9', user_agent: 'Fleet/1.0', target_type: 'user', target_id: caller.userId, outcome: 'success', request_id: origin.requestId, details: { project: 'Fleet' } });
    expect(Date.now() - new Date(entry?.occurred_at ?? 0).getTime()).toBeLessThan(60_000);
  });
  it('writes an attempt by somebody it does not know', async () => {
    await audit.record({ actor: { kind: 'user', userId: null, credential: null }, origin: { ...origin, ip: null, userAgent: null }, action: 'sign_in_rejected', outcome: 'denied' });
    expect(await auditRows('sign_in_rejected')).toMatchObject([{ actor_id: null, credential_kind: null, credential_id: null, ip: null, target_id: null, outcome: 'denied', details: {} }]);
  });
  it('is undone together with the transaction it was written in', async () => {
    const attempt = db.transaction().execute(async (trx) => {
      await audit.record({ ...byCaller(caller), action: 'user_enabled', outcome: 'success' }, trx);
      throw new Error('rolled back');
    });
    await expect(attempt).rejects.toThrow('rolled back');
    expect(await auditRows('user_enabled')).toEqual([]);
  });
});

describe('request context in the running app', () => {
  it('gives every response its own request id, never the one the client sent', async () => {
    const app = await startApp({ TRUSTED_PROXIES: '1' });
    const first = await request(app.getHttpServer()).get('/healthz').set('x-request-id', 'from-client');
    const second = await request(app.getHttpServer()).get('/healthz');
    expect(first.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(second.headers['x-request-id']).not.toBe(first.headers['x-request-id']);
    expect(app.getHttpAdapter().getInstance().get('trust proxy')).toBe(1); // a number, as Express wants a hop count
    await app.close();
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e`
Expected: FAIL. The new modules do not exist.

- [ ] **Step 3: Implement the four files and wire them**

`requestContext` sets `req.headers['x-wilco-client-ip']` to `req.ip ?? ''` and `req.headers['x-request-id']` to `crypto.randomUUID()`, always overwriting, and echoes the id on the response. In `configureApp`, directly after the middleware that sets the response headers and before anything else it registers: `express.set('trust proxy', config.trustedProxies)`, then `express.use(requestContext)`, where `express` is `app.getHttpAdapter().getInstance()`. Because this lives in `configureApp`, `main.ts`, `createApp` and every test application get the same thing. It must run before Better Auth and before every Nest route: they read these two headers and nothing else for the address and the request id. `originOf` returns `null` for an empty address or a missing user agent and a new uuid for a missing or malformed request id, and it cuts the user agent to its first 512 characters. `record` maps the entry to the columns of Task 2 and takes `org_id` from `organisationId`. `AuditLogService` is registered in `AppModule`.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api lint && pnpm --filter @wilco/api typecheck`
Expected: all pass.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/**`, `apps/api/test/**`. Suggested message: `feat(api): add request context and the audit log service`.

---

### Task 4: Better Auth with the allowlist and the Google rules

**Files:**
- Create: `apps/api/src/auth/auth.ts`, `apps/api/src/auth/domain-rule.ts`, `apps/api/test/support/auth.ts`
- Modify: `apps/api/package.json` (dependency `better-auth` 1.7.26), `apps/api/src/app.ts`, `apps/api/src/app.module.ts`, `pnpm-lock.yaml`
- Test: `apps/api/src/auth/domain-rule.spec.ts`, `apps/api/test/auth.e2e-spec.ts`

**Interfaces:**
- Consumes: `Config`, `CONFIG`, `KYSELY`, `DB`, `AppModule`, `configureApp`, `loadConfig`, `testEnv`, `AuditLogService`, `RequestOrigin`, `originOf`, `startApp`, `TEST_ORIGIN`, `freshDatabase`, `rows`, `one`, `auditRows`.
- Produces in `auth/auth.ts`:

```ts
export const AUTH: unique symbol;
export type AuthDeps = {
  db: Kysely<DB>;
  config: Config;
  audit: AuditLogService;
  // Runs just before a session is inserted, after the disabled check. A throw stops the sign-in.
  beforeSession: (user: { id: string; email: string }, origin: RequestOrigin) => Promise<void>;
};
export function createAuth(deps: AuthDeps): Auth;
export type Auth = ReturnType<typeof createAuth>;
```
In this task `AppModule` provides `AUTH` with `beforeSession: async () => {}`. Task 5 passes the membership service instead and changes nothing else in the signature.
- Produces in `auth/domain-rule.ts`: `hostedDomainAllowed(profile: Record<string, unknown> | undefined, allowed: readonly string[]): boolean`. True only when `profile.hd` is a string that equals one of `allowed`, ignoring letter case.
- Produces: Better Auth mounted at `/api/auth`. The session cookie is `better-auth.session_token` (`__Secure-` in front on an https base URL).
- Produces in `test/support/auth.ts`: `cookieOf(response: request.Response): string` (the `name=value` pairs of every `Set-Cookie`, joined with `; `) and `googleSignIn(app: INestApplication, claims: { sub: string; email: string; name?: string; hd?: string }, headers?: Record<string, string>): Promise<request.Response>`. It runs the whole code flow against a stubbed Google and returns the response of the callback.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/api/src/auth/domain-rule.spec.ts
describe('hostedDomainAllowed', () => {
  it.each([
    [{ hd: 'example.com', email: 'jan@example.com' }, true],
    [{ hd: 'EXAMPLE.ORG' }, true],
    [{ hd: 'example.net', email: 'jan@example.com' }, false],
    [{ email: 'jan@example.com' }, false], // an address that ends with the domain is not enough
    [{ hd: 'example.com.example.net' }, false],
    [{ hd: 'team.example.com' }, false],
    [{ hd: 'notexample.com' }, false],
    [{ hd: ['example.com'] }, false],
    [{ hd: '' }, false],
    [undefined, false],
  ])('%j → %s', (profile, expected) => {
    expect(hostedDomainAllowed(profile, ['example.com', 'example.org'])).toBe(expected);
  });
});
```

```ts
// apps/api/test/auth.e2e-spec.ts
const JAN = { sub: 'g-jan', email: 'jan@example.com', name: 'Jan S.', hd: 'example.com' };
const LOOPBACK = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
const janAccount = sql<{ updated_at: Date }>`select a.updated_at from account a join "user" u on u.id = a.user_id where u.email = 'jan@example.com'`;

describe('Google sign-in', () => {
  let app: INestApplication;
  beforeAll(async () => {
    await freshDatabase();
    app = await startApp();
  });
  afterAll(() => app.close());
  it('lets in an account from an allowed hosted domain', async () => {
    const response = await googleSignIn(app, JAN, { 'X-Forwarded-For': '198.51.100.7', 'x-wilco-client-ip': '198.51.100.8' });
    expect(response.status).toBe(302);
    expect(response.headers.location).toBe('/');
    const cookie = String(response.headers['set-cookie']);
    expect(cookie).toMatch(/better-auth\.session_token=[^;]+;.*HttpOnly/);
    expect(cookie).toContain('SameSite=Lax');

    const user = await one(sql<{ id: string }>`select id from "user" where email = 'jan@example.com'`);
    expect(user.id[14]).toBe('7');
    const session = await one(sql<{ id: string }>`select id from session`);

    const [entry] = await auditRows('sign_in');
    expect(entry).toMatchObject({ outcome: 'success', actor_kind: 'user', actor_id: user.id, credential_kind: 'session', credential_id: session.id, via: 'web', details: { method: 'google' } });
    expect(LOOPBACK).toContain(entry?.ip); // neither forged header reached the log
  });
  it('stores no Google token, on the first sign-in or a later one', async () => {
    const tokens = sql<Record<'access_token' | 'refresh_token' | 'id_token', string | null>>`select access_token, refresh_token, id_token from account`;
    expect(await one(tokens)).toEqual({ access_token: null, refresh_token: null, id_token: null });
    await googleSignIn(app, JAN); // a returning sign-in updates the account row
    expect(await one(tokens)).toEqual({ access_token: null, refresh_token: null, id_token: null });
  });
  it.each([
    ['a hosted domain that is not allowed', { sub: 'g-tom', email: 'tom@example.net', name: 'Tom R.', hd: 'example.net' }, 'example.net'],
    ['an address that only ends with an allowed domain', { sub: 'g-piotr', email: 'piotr@example.com', name: 'Piotr' }, null],
  ] as const)('turns away %s, and logs it without the address', async (_label, claims, hostedDomain) => {
    const response = await googleSignIn(app, claims);
    expect(response.headers.location).toMatch(/^\/sign-in\?error=domain_not_allowed/);
    expect(String(response.headers['set-cookie'] ?? '')).not.toContain('session_token');
    expect(await rows(sql`select 1 from "user" where email = ${claims.email}`)).toEqual([]);
    const entry = (await auditRows('sign_in_rejected')).at(-1);
    expect(entry).toMatchObject({ outcome: 'denied', actor_kind: 'user', actor_id: null, details: { reason: 'domain_not_allowed', method: 'google', hostedDomain } });
    expect(JSON.stringify(entry)).not.toContain(claims.email);
  });
  it('turns away a disabled person and writes nothing to their account', async () => {
    const before = await one(janAccount);
    const sessions = await rows(sql`select 1 from session`);
    const jan = await one(sql<{ id: string }>`update "user" set disabled_at = now() where email = 'jan@example.com' returning id`);
    const response = await googleSignIn(app, JAN);
    expect(response.headers.location).toMatch(/^\/sign-in\?error=user_disabled/);
    expect((await one(janAccount)).updated_at).toEqual(before.updated_at);
    expect(await rows(sql`select 1 from session`)).toHaveLength(sessions.length);
    expect((await auditRows('sign_in_rejected')).at(-1)).toMatchObject({ outcome: 'denied', target_type: 'user', target_id: jan.id, details: { reason: 'user_disabled', method: 'google' } });
  });
  it('refuses an id token sent straight to the API', async () => {
    await request(app.getHttpServer()).post('/api/auth/sign-in/social').set('Origin', TEST_ORIGIN).send({ provider: 'google', idToken: { token: 'a.b.c' } }).expect(404);
  });
});

describe('the Better Auth surface', () => {
  let app: INestApplication;
  let cookie: string;
  const post = (path: string, body: object = {}, origin: string | null = TEST_ORIGIN) => {
    const pending = request(app.getHttpServer()).post('/api/auth' + path).set('Cookie', cookie);
    return (origin === null ? pending : pending.set('Origin', origin)).send(body);
  };

  beforeAll(async () => {
    await freshDatabase();
    app = await startApp();
    cookie = cookieOf(await googleSignIn(app, JAN));
  });
  afterAll(() => app.close());
  it('answers only the allowed routes, whatever an upgrade adds', async () => {
    const open = new Set(['POST /sign-in/social', 'GET /callback/:id', 'POST /callback/:id', 'GET /get-session', 'POST /sign-out', 'GET /error', 'POST /dev/sign-in']);
    const api = app.get<Auth>(AUTH).api as Record<string, { path?: string; options?: { method?: string | string[] } }>;
    const endpoints = Object.values(api).filter((endpoint) => endpoint.path);
    expect(endpoints.length).toBeGreaterThan(20);
    for (const { path, options } of endpoints) {
      for (const method of [options?.method ?? 'GET'].flat()) {
        if (method === '*' || open.has(`${method} ${path}`)) continue;
        const url = '/api/auth' + String(path).replace(/:\w+/g, 'x');
        const response = await request(app.getHttpServer())[method.toLowerCase() as 'get' | 'post'](url).set('Cookie', cookie).set('Origin', TEST_ORIGIN).send(method === 'GET' ? undefined : {});
        expect(response.status, `${method} ${path}`).toBe(404);
      }
    }
  });
  it('gives a signed-in person no way to change their own record', async () => {
    const attempts = [['/update-user', { name: 'Root' }], ['/change-email', { newEmail: 'jan@example.net' }], ['/delete-user', {}], ['/link-social', { provider: 'google' }], ['/callback/github', {}]] as const;
    for (const [path, body] of attempts) {
      const response = await post(path, body);
      expect(response.status, path).toBe(404);
      expect(response.headers['content-type']).toContain('application/json');
    }
    expect(await rows(sql`select name, email from "user"`)).toEqual([{ name: 'Jan S.', email: 'jan@example.com' }]);
  });
  it('checks the origin even under test', async () => {
    await post('/sign-out', {}, null).expect(403);
    await post('/sign-out', {}, 'https://example.net').expect(403);
    await post('/sign-in/social', { provider: 'google', callbackURL: 'https://example.net/' }).expect(403);
    const session = await request(app.getHttpServer()).get('/api/auth/get-session').set('Cookie', cookie).expect(200);
    expect(session.body.user.email).toBe('jan@example.com');
  });
  it('signs out and logs it', async () => {
    const session = await one(sql<{ id: string; user_id: string }>`select id, user_id from session`);
    await post('/sign-out').expect(200);
    expect(await rows(sql`select 1 from session`)).toEqual([]);
    expect(await auditRows('sign_out')).toMatchObject([{ outcome: 'success', actor_id: session.user_id, credential_kind: 'session', credential_id: session.id }]);
  });
});

describe('settings that change how Better Auth behaves', () => {
  beforeEach(freshDatabase);
  it('takes the client address from a trusted proxy only', async () => {
    const app = await startApp({ TRUSTED_PROXIES: 'loopback' });
    await googleSignIn(app, JAN, { 'X-Forwarded-For': '198.51.100.7' });
    expect((await auditRows('sign_in'))[0]?.ip).toBe('198.51.100.7');
    await app.close();
  });
  it('limits sign-in attempts per address outside tests', async () => {
    // The application stays under NODE_ENV=test. Only its Better Auth instance is built as outside tests.
    const config = loadConfig(testEnv());
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(config)] })
      .overrideProvider(AUTH)
      .useFactory({ factory: (db: Kysely<DB>, audit: AuditLogService) => createAuth({ db, config: { ...config, nodeEnv: 'development' }, audit, beforeSession: async () => {} }), inject: [KYSELY, AuditLogService] })
      .compile();
    const app = moduleRef.createNestApplication({ logger: false });
    configureApp(app, config);
    await app.listen(0);
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 4; attempt++) {
      const response = await request(app.getHttpServer()).post('/api/auth/sign-in/social').set('Origin', TEST_ORIGIN).send({ provider: 'google', callbackURL: '/' });
      statuses.push(response.status);
    }
    expect(statuses).toEqual([200, 200, 200, 429]);
    await app.close();
  });
  it('marks the cookie Secure when the base URL is https', async () => {
    const app = await startApp({ WILCO_BASE_URL: 'https://wilco.example.com' });
    const response = await googleSignIn(app, JAN);
    expect(String(response.headers['set-cookie'])).toMatch(/__Secure-better-auth\.session_token=[^;]+;.*Secure/);
    await app.close();
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/api add better-auth@1.7.26 --save-exact && pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e`
Expected: FAIL. `./domain-rule.js`, `../src/auth/auth.js` and `./support/auth.js` do not exist.

- [ ] **Step 3: Implement `hostedDomainAllowed` and `test/support/auth.ts`**

`googleSignIn` replaces `globalThis.fetch` for the length of the call and restores it in `finally`. A request to `https://oauth2.googleapis.com/token` is answered with `{ access_token: 'plain-access-token', refresh_token: 'plain-refresh-token', id_token, expires_in: 3600, token_type: 'Bearer', scope: 'openid email profile' }`, where `id_token` is an unsigned token (`base64url(header).base64url(claims).sig`) carrying `iss: 'https://accounts.google.com'`, `aud` the configured client id, `email_verified: true`, `iat`, `exp` and the claims passed in (no `hd` key at all when none is given). Every other request goes to the real `fetch`. It then posts `{ provider: 'google', callbackURL: '/', errorCallbackURL: '/sign-in' }` to `/api/auth/sign-in/social` and gets `/api/auth/callback/google?code=abc&state=<state from the returned url>` with the cookies of the first answer. Both requests carry `Origin` set to the application's `config.baseUrl` (read with `app.get(CONFIG)`) and the extra `headers`. The working original is the test `google flow: start, callback, hd check` in `.superpowers/research/m2/auth-snippets.md`.

- [ ] **Step 4: Implement `createAuth` and mount it**

Start from the complete `auth.ts` in `.superpowers/research/m2/auth-snippets.md` and keep its field maps, `additionalFields`, `generateId: 'uuid'`, `ipAddressHeaders: ['x-wilco-client-ip']` and `disableOriginCheck: false`. These are the differences, and each is a decision:

- `baseURL` is `config.baseUrl` (no path, so Better Auth appends `/api/auth`) and `secret` is `config.authSecret`. `database` is `{ db, type: 'postgres', transaction: true }` with the application's own Kysely instance. No `session.cookieCache`.
- No Google token is kept (decision 14). `databaseHooks.account.create.before` and `databaseHooks.account.update.before` both return `{ data: { ...account, accessToken: null, refreshToken: null, idToken: null } }`. `account: { encryptOAuthTokens: true }` stays next to the field map as a second line.
- `socialProviders.google` exists only when `config.google` is set, with `clientId`, `clientSecret`, `disableIdTokenSignIn: true` and `prompt: 'select_account'`. It has **no** `hd` option (decision 3).
- `rateLimit: { enabled: config.nodeEnv !== 'test', storage: 'memory' }` and no custom rules, so the built-in sign-in rule (3 per 10 s per address) applies. The memory store is one map per process, shared by every Better Auth instance, which is why only one test in the file switches the limiter on.
- The allowlist plugin lets through `GET /get-session`, `POST /sign-out`, `GET /error`, and, only when `config.google` is set, `POST /sign-in/social`, `GET /callback/google` and `POST /callback/google`. Everything else gets `{ response: Response.json({ statusCode: 404, code: 'not_found', message: 'Not found' }, { status: 404 }) }` from its `onRequest`, the same body as milestone 1's final handler. The working plugin is in `plan-findings.md` under "point 7, allowlist". Task 5 adds the development route.
- `user.validateUserInfo` is async and acts only when `source.method === 'oauth'`. First, when `hostedDomainAllowed(source.oauth?.profile, config.allowedEmailDomains)` is false, it records `sign_in_rejected` (outcome `denied`, actor kind `user` with no id, details `{ reason: 'domain_not_allowed', method: 'google', hostedDomain }`, where `hostedDomain` is the `hd` claim lower-cased and cut at 255 characters when it is a string, otherwise `null`) and returns `{ error: 'domain_not_allowed', errorDescription: 'This account is not from an allowed domain.' }`. Second, when `user.id` is present (the actions `sign-in` and `link-account` pass the stored id, not the row; `create-user` passes none) and that row in `"user"` has `disabled_at` set, it records `sign_in_rejected` (target that user, details `{ reason: 'user_disabled', method: 'google' }`) and returns `{ error: 'user_disabled', errorDescription: 'This account has been disabled.' }`. Otherwise it returns nothing. It never puts the email address into the entry.
- `databaseHooks.session.create.before` (its row has no `id` yet) reads the user row with our own `db` (id, email, `disabled_at`). Missing or disabled: record `sign_in_rejected` (target that user, details `{ reason: 'user_disabled', method }`) and throw `new APIError('FORBIDDEN', { code: 'user_disabled', message: 'This account has been disabled.' })`. Otherwise `await deps.beforeSession({ id, email }, origin)`.
- `databaseHooks.session.create.after` (its row has the `id`) records `sign_in` (outcome `success`, actor the session's user with credential `{ kind: 'session', id: session.id }`, details `{ method }`).
- `databaseHooks.session.delete.after` records `sign_out` in the same shape, only when `context?.path === '/sign-out'`. Sessions that expire, and those `MembershipService` deletes in Task 8, are not sign-outs.
- Every hook gets `(row, context)`. `origin` is `originOf(context?.headers ?? context?.request?.headers)`. `context.path` is the route template, not the address: `/callback/:id` for Google, `/dev/sign-in`, `/sign-out`. So `method` is `'dev'` when `context?.path === '/dev/sign-in'` and `'google'` otherwise. Outside an endpoint (a call from Nest code) `context` is null. The working hook shapes are in `plan-findings.md` under "point 2, hooks".

In `configureApp`, directly after `express.use(requestContext)`: `express.use('/api/auth', toNodeHandler(app.get(AUTH)))` with `toNodeHandler` from `better-auth/node`. That puts it after the response-header middleware (so Better Auth's answers carry the headers too), before the Nest routes and before the final 404 handler. Nest's body parser stays on. `createApp`, `main.ts` and a test application that calls `configureApp` all get the mount.

What the hands-on check observed with exactly this setup, so none of it needs probing again:

- Without `hd`, `validateUserInfo` runs for an allowed, a foreign and a missing hosted domain, with `source = { method: 'oauth', action: 'create-user', oauth: { providerId: 'google', profile } }`. A rejection answers `302 /sign-in?error=domain_not_allowed&error_description=...`, the only cookie it sends clears the state cookie, and no user, account or session row is written.
- For a returning person, a rejection in `validateUserInfo` leaves the account row untouched and the session hook never runs, so there is exactly one `sign_in_rejected` entry. With the check only in the session hook, the account row had already been updated.
- `POST /sign-out` fires `session.delete.after` with the full deleted row. After-hooks finish before the response is sent, so a test can read the audit entry at once.
- The fourth `POST /sign-in/social` within ten seconds from one address answers 429 with the header `X-Retry-After: 10` and the body `{ message }`. The address is the one in `x-wilco-client-ip`: a forged `X-Forwarded-For` shares the socket's bucket unless a proxy is trusted.
- On an https base URL the cookie is `__Secure-better-auth.session_token=...; Max-Age=604800; Path=/; HttpOnly; Secure; SameSite=Lax`, and the stubbed flow runs over plain http all the same.
- Errors on the open routes have Better Auth's shape (see Global Constraints): 400 `{ code: 'VALIDATION_ERROR', message }`, 403 `{ code: 'INVALID_ORIGIN', message }`. Do not rewrite them.

Not run: the provider override in `limits sign-in attempts per address outside tests`. It follows the way milestone 1's routing test builds an application from a test module and `configureApp`. If the override does not take, stop and report: do not build the application under another `NODE_ENV`.

Also not run: nulling the access and refresh tokens in the account hooks. Nulling `idToken` this way was run (null after the first and after a returning sign-in, the sign-in still ends in `302 /`), and with `encryptOAuthTokens` alone the access and refresh tokens were hex ciphertext while `id_token` stayed readable. The test `stores no Google token, on the first sign-in or a later one` pins all three. If nulling the access or refresh token breaks the sign-in, keep nulling `idToken`, leave the other two to `encryptOAuthTokens`, change that test to expect a null `id_token` and two values that are not the plain ones, and report the gap.

- [ ] **Step 5: Run the tests**

Run: `pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api lint && pnpm --filter @wilco/api typecheck`
Expected: all pass, the milestone 1 files included (`/api/nothing` is still a JSON 404).

- [ ] **Step 6: Checkpoint**

Files: `apps/api/**`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` if pnpm changed it. Suggested message: `feat(api): add Better Auth with an allowlist and the Google domain rule`.

---

### Task 5: Development sign-in and membership

**Files:**
- Create: `apps/api/src/auth/dev-sign-in.ts`, `apps/api/src/people/membership.service.ts`, `packages/contracts/src/access.ts`
- Modify: `packages/contracts/src/index.ts`, `apps/api/src/auth/auth.ts`, `apps/api/src/app.module.ts`, `apps/api/test/support/auth.ts`
- Test: `apps/api/test/dev-sign-in.e2e-spec.ts`

**Interfaces:**
- Consumes: `createAuth`, `AuthDeps`, `AUTH`, `AuditLogService`, `organisationId`, `RequestOrigin`, `originOf`, `Config.ownerEmail`, `Config.allowedEmailDomains`, `Config.devSignIn`, `cookieOf`, `startApp`, `TEST_ORIGIN`, `freshDatabase`, `rows`, `auditRows`.
- Produces in `@wilco/contracts`: `organisationRoleSchema = z.enum(['Owner', 'Admin', 'Member'])` and `type OrganisationRole`, in a file that imports `* as z from 'zod/mini'` as `health.ts` does. The finished file for Tasks 5, 7 and 8 is `web-snippets/packages/contracts/src/access.ts`: each task adds its part of it.
- Produces: `devSignIn(deps: Pick<AuthDeps, 'config' | 'audit'>): BetterAuthPlugin` with the endpoint `POST /api/auth/dev/sign-in`, body `{ email: string; name: string }`, answer `200 { userId: string }` and the same session cookie as Google. `createAuth` adds the plugin and lets the route through the allowlist only when `config.devSignIn` is true.
- Produces: `MembershipService` (injectable, registered in `AppModule`) with `ensure(user: { id: string; email: string }, origin: RequestOrigin): Promise<OrganisationRole>`. `AppModule` now passes `beforeSession: (user, origin) => membership.ensure(user, origin).then(() => undefined)` to `createAuth`.
- Produces in `test/support/auth.ts`: `signInAs(app: INestApplication, email: string, name: string): Promise<{ cookie: string; userId: string }>`, which signs in through the development route and expects 200.

- [ ] **Step 1: Write the failing test**

```ts
// apps/api/test/dev-sign-in.e2e-spec.ts
describe('development sign-in', () => {
  let app: INestApplication;
  const signIn = (email: string, name: string) => request(app.getHttpServer()).post('/api/auth/dev/sign-in').send({ email, name });
  const roleOf = (email: string) =>
    rows(sql<{ role: string }>`select b.role from role_binding b join "user" u on u.id = b.principal_id where u.email = ${email} and b.scope_type = 'organisation'`);

  beforeAll(async () => {
    await freshDatabase();
    app = await startApp();
  });
  afterAll(() => app.close());
  it('makes the named person Owner at first sign-in, whatever the letter case', async () => {
    const response = await signIn('Anna@Example.com', 'Anna K.').expect(200);
    expect(await roleOf('anna@example.com')).toEqual([{ role: 'Owner' }]);
    const session = await request(app.getHttpServer()).get('/api/auth/get-session').set('Cookie', cookieOf(response)).expect(200);
    expect(session.body.user).toMatchObject({ id: response.body.userId, email: 'anna@example.com', name: 'Anna K.', kind: 'internal' });
    expect(await auditRows('user_role_changed')).toMatchObject([{ actor_kind: 'system', actor_id: null, target_type: 'user', target_id: response.body.userId, outcome: 'success', details: { from: null, to: 'Owner' } }]);
    expect(await auditRows('sign_in')).toMatchObject([{ actor_id: response.body.userId, details: { method: 'dev' } }]);
  });
  it('makes anyone else from an allowed domain a Member, once', async () => {
    await signIn('piotr@example.org', 'Piotr').expect(200);
    await signIn('piotr@example.org', 'Somebody Else').expect(200);
    expect(await roleOf('piotr@example.org')).toEqual([{ role: 'Member' }]);
    expect(await auditRows('user_role_changed')).toHaveLength(2);
    expect(await rows(sql`select name from "user" order by name`)).toEqual([{ name: 'Anna K.' }, { name: 'Piotr' }]);
  });
  it('raises the named person back to Owner', async () => {
    await rows(sql`update role_binding set role = 'Member' where principal_id = (select id from "user" where email = 'anna@example.com')`);
    await signIn('anna@example.com', 'Anna K.').expect(200);
    expect(await roleOf('anna@example.com')).toEqual([{ role: 'Owner' }]);
    expect((await auditRows('user_role_changed')).at(-1)?.details).toEqual({ from: 'Member', to: 'Owner' });
  });
  it.each(['tom@example.net', 'tom@example.com.example.net', 'tom@notexample.com'])('turns away %s and logs the domain only', async (email) => {
    const response = await signIn(email, 'Tom R.').expect(403);
    expect(response.body.code).toBe('domain_not_allowed');
    expect(String(response.headers['set-cookie'] ?? '')).not.toContain('session_token');
    expect(await rows(sql`select 1 from "user" where email = ${email}`)).toEqual([]);
    const entry = (await auditRows('sign_in_rejected')).at(-1);
    expect(entry).toMatchObject({ outcome: 'denied', actor_id: null, details: { reason: 'domain_not_allowed', method: 'dev', hostedDomain: email.split('@')[1] } });
    expect(JSON.stringify(entry)).not.toContain('tom@');
  });
  it('turns away a disabled person', async () => {
    await rows(sql`update "user" set disabled_at = now() where email = 'piotr@example.org'`);
    const sessions = await rows(sql`select 1 from session`);
    const response = await signIn('piotr@example.org', 'Piotr').expect(403);
    expect(response.body.code).toBe('user_disabled');
    expect(await rows(sql`select 1 from session`)).toHaveLength(sessions.length);
    expect((await auditRows('sign_in_rejected')).at(-1)).toMatchObject({ outcome: 'denied', target_type: 'user', details: { reason: 'user_disabled', method: 'dev' } });
  });
  it('asks for an address and a name', async () => {
    await signIn('anna@example.com', '  ').expect(400);
    await request(app.getHttpServer()).post('/api/auth/dev/sign-in').send({ name: 'Anna K.' }).expect(400);
  });
});

describe('sign-in methods that are switched off', () => {
  it('have no routes', async () => {
    await freshDatabase();
    const noDev = await startApp({ DEV_SIGN_IN: 'false' });
    await request(noDev.getHttpServer()).post('/api/auth/dev/sign-in').send({ email: 'anna@example.com', name: 'Anna K.' }).expect(404);
    expect(await rows(sql`select 1 from "user"`)).toEqual([]);
    await noDev.close();
    const noGoogle = await startApp({ GOOGLE_CLIENT_ID: undefined, GOOGLE_CLIENT_SECRET: undefined });
    await request(noGoogle.getHttpServer()).post('/api/auth/sign-in/social').set('Origin', TEST_ORIGIN).send({ provider: 'google', callbackURL: '/' }).expect(404);
    await noGoogle.close();
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test:e2e dev-sign-in`
Expected: FAIL. `POST /api/auth/dev/sign-in` answers 404.

- [ ] **Step 3: Implement the plugin**

Take the plugin `wilco-dev-sign-in` from the complete `auth.ts` in `.superpowers/research/m2/auth-snippets.md` (`findUserByEmail` or `createUser`, then `createSession`, then `setSessionCookie`). Add before any of that: lower-case the address, trim the name (1 to 100 characters, else 400 through the body schema), and when the part after the last `@` is not in `config.allowedEmailDomains`, record `sign_in_rejected` (outcome `denied`, actor kind `user` with no id, details `{ reason: 'domain_not_allowed', method: 'dev', hostedDomain: <that part> }`) and throw `new APIError('FORBIDDEN', { code: 'domain_not_allowed', message: 'This account is not from an allowed domain.' })`. An existing person keeps their stored name. The disabled check, the membership call and the `sign_in` entry need no code here: `createSession` runs the hooks of Task 4. The body schema is classic zod, which a Better Auth endpoint may use: `z.object({ email: z.email(), name: z.string().trim().min(1).max(100) })`. Observed in the hands-on check: a blank name or a missing address answers 400 with Better Auth's body `{ code: 'VALIDATION_ERROR', message }`, the `APIError` answers 403 with `{ code: 'domain_not_allowed', message }`, and `createUser` must be given `{ method: 'dev' }` as its source, or it throws 403 `validation_source_missing` because `validateUserInfo` is set.

- [ ] **Step 4: Implement `MembershipService.ensure`**

In one transaction: read the person's organisation binding. None: insert one with role `Owner` when `user.email` equals `config.ownerEmail` ignoring case, otherwise `Member` (`on conflict do nothing`, so two first sign-ins at once are safe). One that is not `Owner` while the address is the owner's: update it to `Owner`. Anything else: change nothing. Every insert or update writes `user_role_changed` through `AuditLogService.record(..., trx)` with actor `{ kind: 'system', userId: null, credential: null }`, target the person and details `{ from, to }` (`from` is `null` for a first binding). The binding has `principal_type = 'user'`, `scope_type = 'organisation'`, `scope_id` and `org_id` the organisation's id, `created_by` null. Return the resulting role.

- [ ] **Step 5: Run the tests**

Run: `pnpm --filter @wilco/contracts build && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api lint && pnpm --filter @wilco/api typecheck`
Expected: all pass. The route probe of Task 4 still passes with the development route present.

- [ ] **Step 6: Checkpoint**

Files: `packages/contracts/src/**`, `apps/api/**`. Suggested message: `feat(api): add the development sign-in and first-sign-in roles`.

---

### Task 6: Abilities

**Files:**
- Create: `apps/api/src/access/ability.ts`
- Modify: `apps/api/package.json` (dependency `@casl/ability` 7.1.3), `pnpm-lock.yaml`
- Test: `apps/api/src/access/ability.spec.ts`

**Interfaces:**
- Consumes: `Caller`, `OrganisationRole` from `@wilco/contracts`.
- Produces:

```ts
export type CallerBinding = { scopeType: 'organisation'; scopeId: string; role: OrganisationRole }; // project bindings join in milestone 6
export type OrganisationSubject = { id: string };
export type UserSubject = { id: string; orgRole: OrganisationRole | null };
export type AppAbilities =
  | ['read' | 'updateSettings' | 'nameOwner', 'Organisation' | (OrganisationSubject & ForcedSubject<'Organisation'>)]
  | ['read' | 'updateRole' | 'disable', 'User' | (UserSubject & ForcedSubject<'User'>)];
export type AppAbility = MongoAbility<AppAbilities>;
export function defineAbilityFor(caller: Caller, bindings: readonly CallerBinding[]): AppAbility;
```

| Role | `Organisation` | `User` |
|---|---|---|
| Owner | `read`, `updateSettings`, `nameOwner` | `read`, `updateRole`, `disable` |
| Admin | `read` | `read`, `updateRole`, `disable`, and `cannot` `updateRole` or `disable` where `orgRole` is `Owner` |
| Member | `read` | `read` |

- [ ] **Step 1: Write the failing test**

```ts
// apps/api/src/access/ability.spec.ts
const ORG = '019aa0c0-0000-7000-8000-0000000000a0';
const caller: Caller = { userId: '019aa0c0-0000-7000-8000-000000000001', credential: { kind: 'session', id: '019aa0c0-0000-7000-8000-0000000000b0' }, via: 'web', ip: null, userAgent: null, requestId: '019aa0c0-0000-7000-8000-0000000000c0' };
const org = (role: CallerBinding['role']): CallerBinding => ({ scopeType: 'organisation', scopeId: ORG, role });
// Fresh objects each time: subject() tags the object it is given.
const S = {
  org: () => subject('Organisation', { id: ORG }),
  owner: () => subject('User', { id: 'u-owner', orgRole: 'Owner' as const }),
  admin: () => subject('User', { id: 'u-admin', orgRole: 'Admin' as const }),
  member: () => subject('User', { id: 'u-member', orgRole: 'Member' as const }),
};

type Check = (ability: AppAbility) => boolean;
const cases: [name: string, bindings: CallerBinding[], check: Check, expected: boolean][] = [
  ['Owner reads the organisation', [org('Owner')], (a) => a.can('read', S.org()), true],
  ['Owner changes organisation settings', [org('Owner')], (a) => a.can('updateSettings', S.org()), true],
  ['Owner names Owners', [org('Owner')], (a) => a.can('nameOwner', S.org()), true],
  ['Owner changes an Owner', [org('Owner')], (a) => a.can('updateRole', S.owner()), true],
  ['Owner disables an Owner', [org('Owner')], (a) => a.can('disable', S.owner()), true],
  ['Admin reads people', [org('Admin')], (a) => a.can('read', S.owner()), true],
  ['Admin changes a Member', [org('Admin')], (a) => a.can('updateRole', S.member()), true],
  ['Admin changes an Admin', [org('Admin')], (a) => a.can('updateRole', S.admin()), true],
  ['Admin disables a Member', [org('Admin')], (a) => a.can('disable', S.member()), true],
  ['Admin cannot change an Owner', [org('Admin')], (a) => a.can('updateRole', S.owner()), false],
  ['Admin cannot disable an Owner', [org('Admin')], (a) => a.can('disable', S.owner()), false],
  ['Admin cannot name Owners', [org('Admin')], (a) => a.can('nameOwner', S.org()), false],
  ['Admin cannot change organisation settings', [org('Admin')], (a) => a.can('updateSettings', S.org()), false],
  ['Member reads the organisation', [org('Member')], (a) => a.can('read', S.org()), true],
  ['Member reads people', [org('Member')], (a) => a.can('read', S.owner()), true],
  ['Member cannot change a role', [org('Member')], (a) => a.can('updateRole', S.member()), false],
  ['Member cannot disable anyone', [org('Member')], (a) => a.can('disable', S.member()), false],
  ['Member cannot name Owners', [org('Member')], (a) => a.can('nameOwner', S.org()), false],
  ['the highest role wins', [org('Admin'), org('Owner')], (a) => a.can('updateRole', S.owner()), true],
  ['the highest role wins in the other order', [org('Owner'), org('Admin')], (a) => a.can('disable', S.owner()), true],
  ['no binding, no rights', [], (a) => a.can('read', S.org()), false],
];

describe('defineAbilityFor', () => {
  it.each(cases)('%s', (_name, bindings, check, expected) => {
    expect(check(defineAbilityFor(caller, bindings))).toBe(expected);
  });
  it('denies a row nobody tagged', () => {
    expect(defineAbilityFor(caller, [org('Owner')]).can('read', { id: ORG } as never)).toBe(false);
  });
  it('answers for a bare type without its conditions, which is why services pass a tagged row', () => {
    const admin = defineAbilityFor(caller, [org('Admin')]);
    expect(admin.can('updateRole', 'User')).toBe(true);
    expect(admin.can('updateRole', S.owner())).toBe(false);
  });
  it('gives rules that survive JSON and use no wildcard', () => {
    const json = JSON.stringify(defineAbilityFor(caller, [org('Admin')]).rules);
    expect(json).not.toMatch(/"manage"|"all"/);
    const client = createMongoAbility<AppAbility>(JSON.parse(json));
    expect(client.can('updateRole', S.member())).toBe(true);
    expect(client.can('updateRole', S.owner())).toBe(false);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api add @casl/ability@7.1.3 --save-exact && pnpm --filter @wilco/api test ability`
Expected: FAIL. `./ability.js` does not exist.

- [ ] **Step 3: Implement `defineAbilityFor`**

Follow section 1 of `.superpowers/research/m2/casl-snippets.md`, reduced to the two subjects and three roles of the table: `AbilityBuilder<AppAbility>(createMongoAbility)`, explicit action lists, no `manage` and no `all`. Find the highest organisation role first and emit rules for that one role only, or an Admin binding's `cannot` would override an Owner's `can`. The caller is not read yet: tokens narrow the rules in milestone 5, and the parameter is there so that no call site changes then.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test && pnpm --filter @wilco/api lint && pnpm --filter @wilco/api typecheck`
Expected: all pass.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/package.json`, `apps/api/src/access/ability.ts`, `apps/api/src/access/ability.spec.ts`, `pnpm-lock.yaml`. Suggested message: `feat(api): add organisation abilities`.

---

### Task 7: Caller, guard, origin check, `/me` and `/auth/methods`

**Files:**
- Create: `apps/api/src/access/auth.guard.ts`, `apps/api/src/access/session.controller.ts`
- Modify: `packages/contracts/src/access.ts`, `packages/contracts/src/index.ts`, `apps/api/src/people/membership.service.ts`, `apps/api/src/app.module.ts`, `apps/api/src/health/health.controller.ts`
- Test: `apps/api/src/access/auth.guard.spec.ts`, `apps/api/test/me.e2e-spec.ts`

**Interfaces:**
- Consumes: `AUTH`, `Auth`, `CONFIG`, `Caller`, `originOf`, `defineAbilityFor`, `AppAbility`, `CallerBinding`, `MembershipService`, `organisationRoleSchema`, `signInAs`, `startApp`, `freshDatabase`, `rows`.
- Produces in `@wilco/contracts`, in `zod/mini` syntax (wrappers are functions):

```ts
export const authMethodsSchema = z.object({ google: z.boolean(), dev: z.boolean() });
export const personSchema = z.object({ id: z.uuid(), name: z.string(), email: z.email(), image: z.nullable(z.string()), avatar: z.nullable(z.string()) });
export const abilityRuleSchema = z.object({
  action: z.union([z.string(), z.array(z.string())]),
  subject: z.union([z.string(), z.array(z.string())]),
  conditions: z.optional(z.record(z.string(), z.unknown())),
  inverted: z.optional(z.boolean()),
  reason: z.optional(z.string()),
});
export const meSchema = z.object({ user: personSchema, organisationRole: organisationRoleSchema, rules: z.array(abilityRuleSchema) });
// and the types AuthMethods, Person, AbilityRule, Me
```
- Produces in `access/auth.guard.ts`: `AuthGuard` (registered as `APP_GUARD`), `Public()` (a route or controller decorator that opts out), `CurrentCaller()` and `CurrentAbility()` (parameter decorators giving the request's `Caller` and `AppAbility`), and `originAllowed(method: string, origin: string | undefined, baseUrl: string): boolean`.
- Produces: `MembershipService.bindingsOf(userId: string): Promise<CallerBinding[]>`, the person's organisation bindings.
- Produces: `GET /api/v1/auth/methods` (public) answering `AuthMethods`, and `GET /api/v1/me` answering `Me`.

Guard rules, in this order: a route marked `Public()` passes. `auth.api.getSession({ headers })`, with `headers = fromNodeHeaders(req.headers)` from `better-auth/node`, gives no session (it returns `null` for a missing, expired or made-up cookie and does not throw), or `session.user.disabledAt` is set: 401 `unauthenticated`. The person has no organisation binding: 403 `no_organisation_role`. `originAllowed(req.method, req.headers.origin, config.baseUrl)` is false: 403 `origin_not_allowed`. Otherwise the caller is `{ userId: session.user.id, credential: { kind: 'session', id: session.session.id }, ...originOf(headers) }`, the ability is `defineAbilityFor(caller, bindings)`, and both are attached to the request.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/api/src/access/auth.guard.spec.ts
describe('originAllowed', () => {
  it.each([
    ['GET', undefined, true],
    ['HEAD', undefined, true],
    ['OPTIONS', 'https://example.net', true],
    ['POST', 'http://localhost:3000', true],
    ['PATCH', 'http://localhost:3000', true],
    ['POST', undefined, false],
    ['POST', 'null', false],
    ['POST', 'https://example.net', false],
    ['POST', 'http://localhost:4200', false],
    ['POST', 'https://localhost:3000', false],
    ['PUT', 'http://localhost:3000.example.net', false],
    ['DELETE', 'http://localhost:3000/', false],
  ])('%s from %s → %s', (method, origin, expected) => {
    expect(originAllowed(method, origin, 'http://localhost:3000')).toBe(expected);
  });
});
```

```ts
// apps/api/test/me.e2e-spec.ts
describe('who am I', () => {
  let app: INestApplication;
  const me = (cookie?: string) => {
    const call = request(app.getHttpServer()).get('/api/v1/me');
    return cookie ? call.set('Cookie', cookie) : call;
  };

  beforeAll(async () => {
    await freshDatabase();
    app = await startApp();
  });
  afterAll(() => app.close());
  it('tells anyone which sign-in methods are on', async () => {
    await request(app.getHttpServer()).get('/api/v1/auth/methods').expect(200, { google: true, dev: true });
    const noGoogle = await startApp({ GOOGLE_CLIENT_ID: undefined, GOOGLE_CLIENT_SECRET: undefined });
    await request(noGoogle.getHttpServer()).get('/api/v1/auth/methods').expect(200, { google: false, dev: true });
    await noGoogle.close();
  });
  it('answers 401 as JSON without a session, and with a made-up cookie', async () => {
    const response = await me().expect(401);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.body.code).toBe('unauthenticated');
    await me('better-auth.session_token=made-up.value').expect(401);
  });
  it.each([
    ['anna@example.com', 'Anna K.', 'Owner', true],
    ['piotr@example.com', 'Piotr', 'Member', false],
  ] as const)('describes %s', async (email, name, role, mayNameOwners) => {
    const person = await signInAs(app, email, name);
    const body = meSchema.parse((await me(person.cookie).expect(200)).body);
    expect(body.user).toEqual({ id: person.userId, name, email, image: null, avatar: null });
    expect(body.organisationRole).toBe(role);
    const ability = createMongoAbility(body.rules as never);
    expect(ability.can('read', 'Organisation')).toBe(true);
    expect(ability.can('nameOwner', 'Organisation')).toBe(mayNameOwners);
  });
  it('stops a disabled person who still has a session', async () => {
    const jan = await signInAs(app, 'jan@example.com', 'Jan S.');
    await rows(sql`update "user" set disabled_at = now() where id = ${jan.userId}`);
    expect(await rows(sql`select 1 from session where user_id = ${jan.userId}`)).toHaveLength(1);
    const response = await me(jan.cookie).expect(401);
    expect(response.body.code).toBe('unauthenticated');
  });
  it('stops a person with no organisation role', async () => {
    const tom = await signInAs(app, 'tom@example.com', 'Tom R.');
    await rows(sql`delete from role_binding where principal_id = ${tom.userId}`);
    const response = await me(tom.cookie).expect(403);
    expect(response.body.code).toBe('no_organisation_role');
  });
  it('leaves health public, and an unknown path is a 404 without a session, never a 401', async () => {
    await request(app.getHttpServer()).get('/healthz').expect(200, { status: 'ok' });
    await request(app.getHttpServer()).get('/readyz').expect(200);
    const notFound = { statusCode: 404, code: 'not_found', message: 'Not found' };
    for (const path of ['/api/v1/x', '/api/x', '/mcp']) await request(app.getHttpServer()).get(path).expect(404, notFound);
    await request(app.getHttpServer()).post('/api/v1/x').send({}).expect(404, notFound); // no origin either: the guard never ran
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/api test auth.guard; pnpm --filter @wilco/api test:e2e me`
Expected: FAIL. `./auth.guard.js` does not exist, `meSchema` is not exported, `/api/v1/me` answers 404.

- [ ] **Step 3: Add the schemas, the guard, the decorators and the controller**

`originAllowed` is true for `GET`, `HEAD` and `OPTIONS`, and otherwise only when `origin` is exactly `new URL(baseUrl).origin`. `Public()` goes on `HealthController` and on the `auth/methods` route. Unknown paths need nothing: Nest runs a guard only for a request that matched a route, so an unmatched path never reaches `AuthGuard` and gets milestone 1's JSON 404 (`{ statusCode: 404, code: 'not_found', message: 'Not found' }`) with or without a session. `/me` builds its answer from the session's user (`image` and `avatar` may be null), the highest organisation role among the bindings and `ability.rules`. Errors are thrown as Nest exceptions with the body `{ statusCode, code, message }`.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/contracts build && pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api lint && pnpm --filter @wilco/api typecheck`
Expected: all pass, `static-web.e2e-spec.ts` included.

- [ ] **Step 5: Checkpoint**

Files: `packages/contracts/src/**`, `apps/api/**`. Suggested message: `feat(api): add the session guard, the caller and the me endpoint`.

---

### Task 8: People: list, roles, disabling and enabling

**Files:**
- Create: `apps/api/src/people/users.controller.ts`, `apps/api/src/http/zod.pipe.ts`
- Modify: `packages/contracts/src/access.ts`, `packages/contracts/src/index.ts`, `apps/api/src/people/membership.service.ts`, `apps/api/src/app.module.ts`
- Test: `apps/api/src/http/zod.pipe.spec.ts`, `apps/api/test/people.e2e-spec.ts`

**Interfaces:**
- Consumes: `Caller`, `AppAbility`, `CurrentCaller`, `CurrentAbility`, `AuditLogService`, `byCaller`, `organisationId`, `personSchema`, `organisationRoleSchema`, `signInAs`, `startApp`, `TEST_ORIGIN`, `freshDatabase`, `rows`, `one`, `auditRows`.
- Produces in `@wilco/contracts`, in `zod/mini` syntax: `userListItemSchema = z.extend(personSchema, { organisationRole: organisationRoleSchema, disabledAt: z.nullable(z.iso.datetime()) })`, `userListSchema = z.array(userListItemSchema)`, `changeRoleSchema = z.object({ role: organisationRoleSchema })`, and the types `UserListItem`, `ChangeRole`. `z.iso.datetime()` accepts only the UTC form with `Z`, so `disabledAt` is sent as `toISOString()` of the `Date` the driver returns, or as `null`.
- Produces: `class ZodPipe<T> implements PipeTransform` with `constructor(schema: z.core.$ZodType<T>)` and `transform(value: unknown): T`, where `z` is classic `zod`. Both classic and mini schemas satisfy that type, and it parses with `z.safeParse(schema, value)`. On failure it throws 400 `invalid_request` whose message names the fields that failed, never their values.
- Produces on `MembershipService`:

```ts
list(): Promise<UserListItem[]>; // internal people, ordered by name
changeRole(caller: Caller, ability: AppAbility, userId: string, role: OrganisationRole): Promise<UserListItem>;
disable(caller: Caller, ability: AppAbility, userId: string): Promise<UserListItem>;
enable(caller: Caller, ability: AppAbility, userId: string): Promise<UserListItem>;
```
- Produces: `GET /api/v1/users`, `PATCH /api/v1/users/:id/role` (body `ChangeRole`), `POST /api/v1/users/:id/disable`, `POST /api/v1/users/:id/enable`. The three changes answer 200 with the person's `UserListItem`.

| Situation | Answer | Audit entry |
|---|---|---|
| `:id` is not a uuid, or the body does not parse | 400 `invalid_request` | none |
| no internal person with that id | 404 `not_found` | none |
| the caller lacks `updateRole` on that person, or the old or new role is `Owner` and the caller lacks `nameOwner` on the organisation | 403 `forbidden` | `user_role_changed`, outcome `denied`, details `{ from, to }` |
| the caller lacks `disable` on that person (for disable and for enable) | 403 `forbidden` | `user_disabled` or `user_enabled`, outcome `denied` |
| a person disables themselves | 409 `cannot_disable_self` | none |
| the change would leave no Owner who is not disabled | 409 `last_owner` | none |
| the role is already that role, or the person is already disabled or enabled | 200, nothing changes | none |
| the change happens | 200 | `user_role_changed` with `{ from, to }`, `user_disabled` or `user_enabled`, outcome `success`, in the same transaction |

- [ ] **Step 1: Write the failing test**

```ts
// apps/api/src/http/zod.pipe.spec.ts (here `z` is classic zod, and `changeRoleSchema` is a mini schema)
it('parses with classic and with mini schemas', () => {
  expect(new ZodPipe(z.uuid()).transform('019aa0c0-0000-7000-8000-000000000001')).toBe('019aa0c0-0000-7000-8000-000000000001');
  expect(new ZodPipe(changeRoleSchema).transform({ role: 'Admin' })).toEqual({ role: 'Admin' });
});
it('answers 400 naming the field, never its value', () => {
  let thrown: unknown;
  try {
    new ZodPipe(changeRoleSchema).transform({ role: 'Boss' });
  } catch (error) {
    thrown = error;
  }
  const body = (thrown as BadRequestException).getResponse();
  expect(body).toMatchObject({ statusCode: 400, code: 'invalid_request' });
  expect(JSON.stringify(body)).toContain('role');
  expect(JSON.stringify(body)).not.toContain('Boss');
});
```

```ts
// apps/api/test/people.e2e-spec.ts
type Person = { cookie: string; userId: string };

describe('people', () => {
  let app: INestApplication;
  let anna: Person;
  let piotr: Person;
  let jan: Person;
  let tom: Person;

  const call = (who: Person, method: 'get' | 'post' | 'patch', path: string, body?: object, origin: string | null = TEST_ORIGIN) => {
    const pending = request(app.getHttpServer())[method](`/api/v1${path}`).set('Cookie', who.cookie);
    return (origin === null ? pending : pending.set('Origin', origin)).send(body);
  };
  const changeRole = (who: Person, target: Person, role: string) => call(who, 'patch', `/users/${target.userId}/role`, { role });
  const setRole = (who: Person, role: string) => rows(sql`update role_binding set role = ${role} where principal_id = ${who.userId}`);
  const roleOf = async (who: Person) => (await one(sql<{ role: string }>`select role from role_binding where principal_id = ${who.userId}`)).role;
  const disabled = () => rows(sql`select 1 from "user" where disabled_at is not null`);

  beforeEach(async () => {
    await freshDatabase();
    app = await startApp();
    anna = await signInAs(app, 'anna@example.com', 'Anna K.');
    piotr = await signInAs(app, 'piotr@example.com', 'Piotr');
    jan = await signInAs(app, 'jan@example.com', 'Jan S.');
    tom = await signInAs(app, 'tom@example.com', 'Tom R.');
  });
  afterEach(() => app.close());
  it('lists everyone for any member', async () => {
    const list = userListSchema.parse((await call(tom, 'get', '/users').expect(200)).body);
    expect(list.map((person) => [person.name, person.organisationRole, person.disabledAt])).toEqual([
      ['Anna K.', 'Owner', null],
      ['Jan S.', 'Member', null],
      ['Piotr', 'Member', null],
      ['Tom R.', 'Member', null],
    ]);
  });
  it('lets the Owner change a role and logs it with the request', async () => {
    const response = await changeRole(anna, piotr, 'Admin').expect(200);
    expect(userListItemSchema.parse(response.body)).toMatchObject({ id: piotr.userId, organisationRole: 'Admin' });
    expect(await roleOf(piotr)).toBe('Admin');
    const session = await one(sql<{ id: string }>`select id from session where user_id = ${anna.userId}`);
    expect((await auditRows('user_role_changed')).at(-1)).toMatchObject({ outcome: 'success', actor_kind: 'user', actor_id: anna.userId, credential_kind: 'session', credential_id: session.id, target_type: 'user', target_id: piotr.userId, request_id: response.headers['x-request-id'], details: { from: 'Member', to: 'Admin' } });
    await changeRole(anna, piotr, 'Owner').expect(200); // an Owner names another Owner
    expect(await roleOf(piotr)).toBe('Owner');
  });
  it('lets an Admin manage Members and Admins but never an Owner, and logs what it refused', async () => {
    await setRole(piotr, 'Admin');
    await changeRole(piotr, jan, 'Admin').expect(200);
    await changeRole(piotr, anna, 'Member').expect(403);
    await changeRole(piotr, jan, 'Owner').expect(403);
    await call(piotr, 'post', `/users/${anna.userId}/disable`).expect(403);
    expect([await roleOf(anna), await roleOf(jan)]).toEqual(['Owner', 'Admin']);
    const denied = (await auditRows()).filter((entry) => entry.outcome === 'denied');
    expect(denied.map((entry) => [entry.action, entry.target_id, entry.actor_id, entry.details])).toEqual([
      ['user_role_changed', anna.userId, piotr.userId, { from: 'Owner', to: 'Member' }],
      ['user_role_changed', jan.userId, piotr.userId, { from: 'Admin', to: 'Owner' }],
      ['user_disabled', anna.userId, piotr.userId, {}],
    ]);
  });
  it('gives a Member no way to change anyone', async () => {
    const response = await changeRole(tom, jan, 'Admin').expect(403);
    expect(response.body.code).toBe('forbidden');
    await call(tom, 'post', `/users/${jan.userId}/disable`).expect(403);
    await call(tom, 'post', `/users/${jan.userId}/enable`).expect(403);
    expect(await roleOf(jan)).toBe('Member');
    expect(await disabled()).toEqual([]);
  });
  it('never leaves the organisation without an active Owner', async () => {
    const alone = await changeRole(anna, anna, 'Member').expect(409);
    expect(alone.body.code).toBe('last_owner');
    await setRole(piotr, 'Owner');
    await rows(sql`update "user" set disabled_at = now() where id = ${piotr.userId}`);
    await changeRole(anna, anna, 'Admin').expect(409); // a disabled Owner does not count
    expect(await roleOf(anna)).toBe('Owner');
    const self = await call(anna, 'post', `/users/${anna.userId}/disable`).expect(409);
    expect(self.body.code).toBe('cannot_disable_self');
  });
  it('holds when two Owners demote each other at the same moment', async () => {
    await setRole(piotr, 'Owner');
    const answers = await Promise.all([changeRole(anna, piotr, 'Member'), changeRole(piotr, anna, 'Member')]);
    const statuses = answers.map((answer) => answer.status).sort();
    expect(statuses[0]).toBe(200);
    expect([403, 409]).toContain(statuses[1]); // 403 when the loser's guard already saw the demotion, 409 when it had not
    expect(await rows(sql`select 1 from role_binding where role = 'Owner'`)).toHaveLength(1);
  });
  it('disables a person at once, and enabling brings them back', async () => {
    await call(anna, 'post', `/users/${jan.userId}/disable`).expect(200);
    expect(await rows(sql`select 1 from session where user_id = ${jan.userId}`)).toEqual([]);
    await call(jan, 'get', '/me').expect(401);
    await request(app.getHttpServer()).post('/api/auth/dev/sign-in').send({ email: 'jan@example.com', name: 'Jan S.' }).expect(403);
    const list = userListSchema.parse((await call(anna, 'get', '/users').expect(200)).body);
    expect(list.find((person) => person.id === jan.userId)?.disabledAt).not.toBeNull();

    await call(anna, 'post', `/users/${jan.userId}/enable`).expect(200);
    await signInAs(app, 'jan@example.com', 'Jan S.');
    const byAnna = (await auditRows()).filter((entry) => entry.actor_id === anna.userId && entry.target_id === jan.userId);
    expect(byAnna.map((entry) => [entry.action, entry.outcome])).toEqual([['user_disabled', 'success'], ['user_enabled', 'success']]);
  });
  it('refuses a change that comes from another origin or from none', async () => {
    for (const origin of [null, 'https://example.net', 'null']) {
      const response = await call(anna, 'post', `/users/${jan.userId}/disable`, undefined, origin).expect(403);
      expect(response.body.code).toBe('origin_not_allowed');
    }
    expect(await disabled()).toEqual([]);
  });
  it('refuses bad input, unknown people and callers without a session', async () => {
    await changeRole(anna, jan, 'Boss').expect(400);
    await call(anna, 'patch', '/users/not-a-uuid/role', { role: 'Admin' }).expect(400);
    await call(anna, 'patch', '/users/019aa0c0-0000-7000-8000-000000000000/role', { role: 'Admin' }).expect(404);
    await request(app.getHttpServer()).get('/api/v1/users').expect(401);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test zod.pipe; pnpm --filter @wilco/api test:e2e people`
Expected: FAIL. `./zod.pipe.js` does not exist, `userListSchema` is not exported and `/api/v1/users` answers 404.

- [ ] **Step 3: Add the schemas, `ZodPipe`, the service methods and the controller**

`disabledAt` in every answer is `disabled_at?.toISOString() ?? null`. The controller is thin: it validates `:id` with `new ZodPipe(z.uuid())` and the body with `new ZodPipe(changeRoleSchema)`, takes the caller and the ability from the decorators of Task 7, and calls the service. `POST` routes answer 200, not Nest's default 201.

Each of the three changes runs in one transaction that starts with `select id from organisation for no key update`. That lock makes concurrent role and disable changes wait for each other, which is what keeps the last-Owner check true. It must not be `for update`: that would also block the foreign-key check of any `audit_log` insert made on another connection while the transaction is open. Inside it, in the order of the table above: load the person and their current organisation role, check the ability on a tagged row (`subject('User', { id, orgRole })`, and `subject('Organisation', { id })` for `nameOwner`), check the two 409 rules, write the change and its audit entry with the transaction as executor. Never check a bare subject type. "Active Owner" means an `Owner` binding whose person has `disabled_at` null. Disabling sets `disabled_at = now()` and deletes that person's rows in `session` in the same transaction. Enabling sets it to null.

A denied attempt must leave its audit entry behind although the request fails, and it must be written only after the lock is gone. So inside the transaction only throw (an error that carries the entry). Once `db.transaction().execute(...)` has rejected and so rolled back, write the entry with the plain connection (`audit.record(entry)` with no executor), and then answer 403 `forbidden`. Never write to `audit_log` on a second connection while the transaction is still open.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/contracts build && pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api lint && pnpm --filter @wilco/api typecheck`
Expected: all pass. Run `pnpm --filter @wilco/api test:e2e people` five more times: the two-Owners test must pass every time.

- [ ] **Step 5: Checkpoint**

Files: `packages/contracts/src/**`, `apps/api/**`. Suggested message: `feat(api): add the people API with role changes and disabling`.

---

### Task 9: Web: session store, route guards and the sign-in page

**Files:**
- Create: `apps/web/src/app/session/session.client.ts`, `session.store.ts`, `session.guards.ts`, `testing.ts`, `apps/web/src/app/sign-in/sign-in-page.ts`, `sign-in-page.html`
- Modify: `apps/web/src/app/app.routes.ts`, `apps/web/src/app/app.config.ts`
- Test: `apps/web/src/app/session/session.client.spec.ts`, `session.store.spec.ts`, `session.guards.spec.ts`, `apps/web/src/app/sign-in/sign-in-page.spec.ts`, `apps/web/src/app/app.config.spec.ts`

**Starting point:** `.superpowers/research/m2/web-snippets/apps/web/src/app/` holds a working version of every file this task creates and of `app.routes.ts`. Its four specs are the first four listings below, formatted, and they pass against its code. Start from those files. The snippets lack the change to `app.config.ts` and its spec, which this task adds.

**Interfaces:**
- Consumes: `meSchema`, `authMethodsSchema`, `Me`, `AuthMethods` from `@wilco/contracts`; `StatusPage`; the routes `GET /api/v1/me`, `GET /api/v1/auth/methods`, `POST /api/auth/dev/sign-in`, `POST /api/auth/sign-in/social`, `POST /api/auth/sign-out`.
- Produces `SessionClient` (root-provided), the only place that calls these routes:

```ts
export type DevSignInResult = 'ok' | 'domain_not_allowed' | 'user_disabled' | 'failed';
me(): Promise<Me | null>;                 // null on 401, on any failure and on a body that does not parse
methods(): Promise<AuthMethods>;          // { google: false, dev: false } when it cannot ask
devSignIn(email: string, name: string): Promise<DevSignInResult>; // 403 answers carry `code`
googleUrl(): Promise<string | null>;      // posts { provider: 'google', callbackURL: '/', errorCallbackURL: '/sign-in' } and returns `url`
signOut(): Promise<void>;                 // posts {} as JSON
```
- Produces `SessionStore` (root-provided): `readonly person: Signal<Me['user'] | null>`, `readonly role: Signal<Me['organisationRole'] | null>`, `readonly rules: Signal<Me['rules']>` (empty when nobody is signed in), `load(): Promise<void>` (asks once; later calls return the same promise), `refresh(): Promise<void>` (asks again), `signOut(): Promise<void>` (calls the client, clears the signals, navigates with `router.navigateByUrl('/sign-in')`). The existing `provideAppInitializer` in `app.config.ts` also calls `void inject(SessionStore).load()`: it starts the load and does not wait for it, so that a page without a guard (the not-found page) gets the person too.
- Produces in `session.guards.ts`: `signedIn: CanActivateFn` (waits for `load()`; nobody signed in gives the `UrlTree` for `/sign-in`) and `signedOut: CanActivateFn` (somebody signed in gives the `UrlTree` for `/`).
- Produces `SignInPage` (route `sign-in`) and `LEAVE_APP: InjectionToken<(url: string) => void>`, whose default assigns `window.location.href`. Routes become three entries in this order: the existing `''` route (`StatusPage`, its title kept) with `canActivate: [signedIn]` added; `{ path: 'sign-in', component: SignInPage, canActivate: [signedOut], title: $localize`Sign in – wilco` }`; and the existing wildcard route (`NotFoundPage`, its title kept), which stays last and gets no guard.
- Produces in `session/testing.ts`, for specs only: `ANNA: Me`, with user `{ id: '019aa0c0-0000-7000-8000-000000000001', name: 'Anna K.', email: 'anna@example.com', image: null, avatar: null }`, role `Owner` and rules `[{ action: ['read', 'nameOwner'], subject: 'Organisation' }]`.

What the sign-in page shows: an `<h1>` "Sign in" in the display font. A button "Sign in with Google" when `google` is on. When `dev` is on, a form under the small heading "Development sign-in" with two labelled fields, "Email" (`type="email"`, `name="email"`) and "Name" (`name="name"`), and a button "Sign in". One sentence in an element with `role="alert"` when there is something to say:

| Cause | Sentence |
|---|---|
| `?error=domain_not_allowed`, or the development sign-in answered `domain_not_allowed` | This account is not from an allowed domain. |
| `?error=user_disabled`, or the development sign-in answered `user_disabled` | This account has been disabled. |
| any other `?error=`, or the development sign-in answered `failed`, or Google gave no address | Sign-in failed. Try again. |

A successful development sign-in calls `SessionStore.refresh()` and navigates with `router.navigateByUrl('/')`. The Google button calls `googleUrl()` and hands the address to `LEAVE_APP`.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/web/src/app/session/session.client.spec.ts
const answer = (status: number, body?: unknown) =>
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(body === undefined ? null : JSON.stringify(body), { status }));
const sent = (fetch: ReturnType<typeof answer>) => {
  const [url, init] = fetch.mock.calls.at(-1) ?? [];
  return { url, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined };
};

describe('SessionClient', () => {
  const client = () => TestBed.inject(SessionClient);
  afterEach(() => vi.restoreAllMocks());
  it('reads the current person, and nobody when the answer is not a person', async () => {
    const fetch = answer(200, ANNA);
    expect(await client().me()).toEqual(ANNA);
    expect(sent(fetch)).toEqual({ url: '/api/v1/me', method: 'GET', body: undefined });
    for (const [status, body] of [[401, undefined], [500, undefined], [200, { user: 'nonsense' }]] as const) {
      answer(status, body);
      expect(await client().me()).toBeNull();
    }
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
    expect(await client().me()).toBeNull();
    expect(await client().methods()).toEqual({ google: false, dev: false });
  });
  it.each([
    [200, { userId: ANNA.user.id }, 'ok'],
    [403, { code: 'domain_not_allowed' }, 'domain_not_allowed'],
    [403, { code: 'user_disabled' }, 'user_disabled'],
    [429, undefined, 'failed'],
  ] as const)('reports a development sign-in answered %i %j as %s', async (status, body, result) => {
    const fetch = answer(status, body);
    expect(await client().devSignIn('anna@example.com', 'Anna K.')).toBe(result);
    expect(sent(fetch)).toEqual({ url: '/api/auth/dev/sign-in', method: 'POST', body: { email: 'anna@example.com', name: 'Anna K.' } });
  });
  it('gets the address to continue at Google, or none', async () => {
    const fetch = answer(200, { url: 'https://accounts.example.com/start?state=abc', redirect: true });
    expect(await client().googleUrl()).toBe('https://accounts.example.com/start?state=abc');
    expect(sent(fetch)).toEqual({ url: '/api/auth/sign-in/social', method: 'POST', body: { provider: 'google', callbackURL: '/', errorCallbackURL: '/sign-in' } });
    answer(429);
    expect(await client().googleUrl()).toBeNull();
  });
  it('signs out', async () => {
    const fetch = answer(200, { success: true });
    await client().signOut();
    expect(sent(fetch)).toEqual({ url: '/api/auth/sign-out', method: 'POST', body: {} });
  });
});
```

```ts
// apps/web/src/app/session/session.store.spec.ts
function setup() {
  const client = { me: vi.fn(() => Promise.resolve<Me | null>(ANNA)), signOut: vi.fn(() => Promise.resolve()) };
  TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: SessionClient, useValue: client }] });
  return { client, store: TestBed.inject(SessionStore), router: TestBed.inject(Router) };
}

describe('SessionStore', () => {
  it('has nobody before it has asked', () => {
    const { store } = setup();
    expect([store.person(), store.role(), store.rules()]).toEqual([null, null, []]);
  });
  it('loads the person, their role and their rules once, and again on refresh', async () => {
    const { client, store } = setup();
    await Promise.all([store.load(), store.load()]);
    await store.load();
    expect([store.person(), store.role(), store.rules()]).toEqual([ANNA.user, 'Owner', ANNA.rules]);
    expect(client.me).toHaveBeenCalledTimes(1);
    await store.refresh();
    expect(client.me).toHaveBeenCalledTimes(2);
  });
  it('signs out, forgets the person and goes to the sign-in page', async () => {
    const { client, store, router } = setup();
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    await store.load();
    await store.signOut();
    expect(client.signOut).toHaveBeenCalledOnce();
    expect([store.person(), store.role(), store.rules()]).toEqual([null, null, []]);
    expect(navigate).toHaveBeenCalledWith('/sign-in');
  });
});
```

```ts
// apps/web/src/app/session/session.guards.spec.ts
// Nothing is loaded beforehand, so a guard that did not wait for the first load would see nobody.
async function run(guard: CanActivateFn, me: Me | null): Promise<true | string> {
  TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: SessionClient, useValue: { me: () => Promise.resolve(me) } }] });
  const result = await TestBed.runInInjectionContext(() => guard({} as never, {} as never));
  return result === true ? true : TestBed.inject(Router).serializeUrl(result as UrlTree);
}

describe('route guards', () => {
  it('let a signed-in person into the app', async () => expect(await run(signedIn, ANNA)).toBe(true));
  it('send anyone else to the sign-in page', async () => expect(await run(signedIn, null)).toBe('/sign-in'));
  it('keep a signed-in person off the sign-in page', async () => expect(await run(signedOut, ANNA)).toBe('/'));
  it('show the sign-in page to anyone else', async () => expect(await run(signedOut, null)).toBe(true));
});
```

```ts
// apps/web/src/app/app.config.spec.ts
it('starts loading the session when the app starts, without waiting for the answer', async () => {
  const me = vi.fn(() => new Promise<null>(() => undefined)); // never answers
  TestBed.configureTestingModule({ providers: [...appConfig.providers, { provide: SessionClient, useValue: { me } }] });
  await TestBed.inject(ApplicationInitStatus).donePromise;
  expect(me).toHaveBeenCalledOnce();
});
it('keeps the routes in order, each with a title, the not-found page last and without a guard', () => {
  expect(routes.map((route) => [route.path, route.title, route.canActivate?.length ?? 0])).toEqual([
    ['', 'Status – wilco', 1],
    ['sign-in', 'Sign in – wilco', 1],
    ['**', 'Page not found – wilco', 0],
  ]);
});
```

```ts
// apps/web/src/app/sign-in/sign-in-page.spec.ts
async function render(options: { methods?: AuthMethods; error?: string; dev?: DevSignInResult } = {}) {
  const client = {
    methods: () => Promise.resolve(options.methods ?? { google: true, dev: true }),
    devSignIn: vi.fn(() => Promise.resolve(options.dev ?? 'ok')),
    googleUrl: vi.fn(() => Promise.resolve('https://accounts.example.com/start')),
  };
  const store = { refresh: vi.fn(() => Promise.resolve()) };
  const leave = vi.fn();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: client },
      { provide: SessionStore, useValue: store },
      { provide: LEAVE_APP, useValue: leave },
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(options.error ? { error: options.error } : {}) } } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(SignInPage);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const alert = () => el.querySelector('[role="alert"]')?.textContent?.trim();
  const google = () => [...el.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Sign in with Google');
  const submit = async (email: string, name: string) => {
    for (const [field, value] of [['email', email], ['name', name]] as const) {
      const input = el.querySelector<HTMLInputElement>(`input[name="${field}"]`);
      if (!input) throw new Error(`no field ${field}`);
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };
  return { fixture, el, client, store, leave, navigate, alert, google, submit };
}

describe('SignInPage', () => {
  it('has one page heading, two labelled fields and nothing to say', async () => {
    const { el, alert } = await render();
    expect([...el.querySelectorAll('h1')].map((heading) => heading.textContent?.trim())).toEqual(['Sign in']);
    const labels = [...el.querySelectorAll('label')].map((label) => [label.textContent?.trim(), (label.control as HTMLInputElement | null)?.name]);
    expect(labels).toEqual([['Email', 'email'], ['Name', 'name']]);
    expect(alert()).toBeUndefined();
  });
  it('offers only the methods that are on', async () => {
    const onlyGoogle = await render({ methods: { google: true, dev: false } });
    expect([onlyGoogle.google() !== undefined, onlyGoogle.el.querySelector('form') !== null]).toEqual([true, false]);
    const onlyDev = await render({ methods: { google: false, dev: true } });
    expect([onlyDev.google() !== undefined, onlyDev.el.querySelector('form') !== null]).toEqual([false, true]);
  });
  it.each([
    ['domain_not_allowed', 'This account is not from an allowed domain.'],
    ['user_disabled', 'This account has been disabled.'],
    ['unable_to_get_user_info', 'Sign-in failed. Try again.'],
  ])('explains ?error=%s', async (error, sentence) => {
    expect((await render({ error })).alert()).toBe(sentence);
  });
  it('continues at Google', async () => {
    const { fixture, google, leave } = await render();
    google()?.click();
    await fixture.whenStable();
    expect(leave).toHaveBeenCalledWith('https://accounts.example.com/start');
  });
  it('signs in for development and opens the app', async () => {
    const { client, store, navigate, submit } = await render();
    await submit('anna@example.com', 'Anna K.');
    expect(client.devSignIn).toHaveBeenCalledWith('anna@example.com', 'Anna K.');
    expect(store.refresh).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith('/');
  });
  it('says why a development sign-in was refused and stays', async () => {
    const { alert, navigate, submit } = await render({ dev: 'domain_not_allowed' });
    await submit('tom@example.net', 'Tom R.');
    expect(alert()).toBe('This account is not from an allowed domain.');
    expect(navigate).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test`
Expected: FAIL. The new modules do not exist.

- [ ] **Step 3: Implement the client, the store, the guards, the page and the routes**

`SessionClient` uses `fetch` with relative addresses, JSON bodies and a 5 second `AbortSignal.timeout`, as `ReadinessClient` does. No HTTP library, and no code outside it calls these routes. It reads `code` from Better Auth's own error body on a 403 and treats every other failure as `failed`. The development form needs no `@angular/forms`: plain `<label for>` and `<input name>`, `(submit)` with `preventDefault()`, and `new FormData(event.target as HTMLFormElement)`. The page runs its asynchronous work (loading the methods, the Google button, the form) inside `PendingTasks.run`, as `StatusPage` does, which is what lets `fixture.whenStable()` wait for it. In `app.config.ts`, add `void inject(SessionStore).load();` inside the existing `provideAppInitializer` callback, after `inject(ThemeService)`. Neither test in `app.config.spec.ts` was run in the web check: if `TestBed` cannot take `appConfig.providers` as they are, drop the first one, keep the line, rely on the not-found check in Task 10 Step 6, and report. The page is a card (`background: var(--card)`, radius 12 px, `box-shadow: var(--card-shadow)`, 32 px padding, at most 400 px wide) centred on the canvas under the top bar. It uses the shared classes from `src/styles.css` the way `StatusPage` does: `.page` on its root, `.page-title` on the `<h1>`, `.focus-ring` on every control. Read their definitions first, and delete the copies of those styles that the snippet's component carries (its `h1` rule and its `:focus-visible` rules). "Sign in with Google" is the page's main action: a pill 36 px high in `var(--accent)` with `var(--on-accent)` text. The two fields are 36 px high pills in `var(--field)` with `box-shadow: inset 0 0 0 1px var(--control-ring)`, like the search field in the mockup, and the form's button is an ink pill (`var(--ink)`, `var(--on-ink)`). All strings are wrapped for translation, attributes included (the template i18n lint rule may be on). No colour literal anywhere, and no inline script or inline event handler: the page must work under the Content-Security-Policy of the Global Constraints.

- [ ] **Step 4: Run the tests, the linter and the build**

Run: `pnpm --filter @wilco/web test && pnpm --filter @wilco/web lint && pnpm --filter @wilco/web typecheck && pnpm --filter @wilco/web build && pnpm run format:check`
Expected: all pass.

- [ ] **Step 5: Look at it**

Start the database, migrate, and start both servers, the last two each in its own terminal. The base URL must be the dev server's, or every change is refused for its origin:

```bash
docker compose up -d --wait db
MIGRATION_DATABASE_URL=postgres://wilco_migrator:wilco_migrator@localhost:54320/wilco pnpm --filter @wilco/api migrate
DATABASE_URL=postgres://wilco_app:wilco_app@localhost:54320/wilco WILCO_BASE_URL=http://localhost:4200 BETTER_AUTH_SECRET=dev-only-secret-change-me-dev-only-secret ALLOWED_EMAIL_DOMAINS=example.com OWNER_EMAIL=anna@example.com DEV_SIGN_IN=true pnpm --filter @wilco/api start
pnpm --filter @wilco/web start
```

Open `http://localhost:4200`. Expected: it lands on `/sign-in`. Take a screenshot of the page in light and in dark, and one of `http://localhost:4200/sign-in?error=domain_not_allowed`. There is no mockup of this page: compare the heading, the card and the pills with the page heading, the cards and the search field of `docs/design/beacon/board-light.png` and `board-dark.png`. Then sign in as `anna@example.com` with the name `Anna K.` (expected: the status page at `/`), reload (expected: still the status page), open `/sign-in` by hand (expected: back at `/`), and try `tom@example.net` in a private window (expected: the domain sentence). Check with the keyboard alone that both fields and both buttons can be reached and used and that focus is visible. Then stop both servers and look at the built app, because only the API sends the Content-Security-Policy: run `docker compose up --build -d --wait`, open `http://localhost:3000` with the browser console open, and sign in as `anna@example.com` again. The browser console must show no CSP violation. Finish with `docker compose down`. Report what was checked and attach the screenshots.

- [ ] **Step 6: Checkpoint**

Files: `apps/web/**`. Suggested message: `feat(web): add the session store, route guards and the sign-in page`.

---

### Task 10: Web: the face and the user menu

**Files:**
- Create: `apps/web/src/app/people/face-index.ts`, `face.ts`, `face.html`, `apps/web/src/app/shell/user-menu.ts`, `user-menu.html`
- Modify: `apps/web/package.json` (dependencies `@angular/cdk` 22.3.0 and `@angular/forms` 22.3.0), `apps/web/src/styles/tokens.css`, `scripts/tokens.test.mjs`, `apps/web/src/app/shell/top-bar.ts`, `top-bar.html`, `top-bar.spec.ts`, `pnpm-lock.yaml`
- Test: `apps/web/src/app/people/face-index.spec.ts`, `face.spec.ts`, `apps/web/src/app/shell/user-menu.spec.ts`, `top-bar.spec.ts`, `scripts/tokens.test.mjs`

**Starting point:** `.superpowers/research/m2/web-snippets/` holds working versions of `face-index.ts`, `face.ts`, `face.html`, `user-menu.ts`, `user-menu.html`, `top-bar.ts`, `top-bar.html`, their specs, `tokens.css` and `scripts/tokens.test.mjs`. They were made with five faces. Start from them and make them four, as this task says: no fifth drawing (the `@default` branch of `face.html`), no `--face-5` tokens, no `'marta'` in the token test, and the modulo and the expected values from the listings below.

**Interfaces:**
- Consumes: `SessionStore` (`person`, `signOut`), `ThemeService` (`choice`, `set`), `TopBar`, `ANNA` from `session/testing.ts`, the tokens.
- Produces: `faceIndex(id: string): number`, from 0 to 3.
- Produces: `Face` (selector `app-face`) with inputs `person: { id: string; name: string; image: string | null }` (required) and `size: number` (default 22, in px). The host has `role="img"` and `aria-label` equal to the person's name.
- Produces: `UserMenu` (selector `app-user-menu`), shown by `TopBar` on the right when `SessionStore.person()` is set.
- Produces in `tokens.css`, in each of the three blocks: `--face-1` to `--face-4`, `--face-1-ink` to `--face-4-ink`, and `--face-1-shade`, `--face-2-shade`, `--face-4-shade` (drawing 3 has no shade), with the mockups' values for `anna`, `piotr`, `jan`, `tom` in that order. There is no `--face-5`.

The four drawings are the contents of the `<svg viewBox="0 0 24 24">` elements in `docs/design/beacon/board-light.html` whose `aria-label` is `Anna K.`, `Piotr`, `Jan S.` and `Tom R.`, copied exactly, with `--face-<name>` replaced by `--face-<number>`. Each keeps its own shape: the `border-radius` of its `<svg>` (50%, 30%, 38%, 50%) and its `background: var(--face-<number>)`, but not the `box-shadow` ring some carry where the mockup stacks faces. Every colour in a drawing is a `var(--face-...)`, never a literal: the colour-literal token test reads this file too. The drawing labelled `Marta, customer` is not used: it is the customer's face of phase 4. The drawn `<svg>` is `aria-hidden`, carries `width` and `height` equal to `size`, and `data-face` with its number, 1 to 4. A photo is an `<img>` with the same size, `border-radius: 50%`, `alt=""` and `referrerpolicy="no-referrer"`. When it fails to load, the drawing takes its place.

The user menu: a round button holding the person's face at 30 px, with `aria-haspopup="menu"`, `aria-expanded` and the accessible name "Signed in as Anna K." (the person's name). It opens a panel with `role="menu"` under the button, aligned to its right edge: the person's name (14 px, weight 600) and email (12 px, `var(--text3)`), then a group (`role="group"`) labelled "Theme" with three `menuitemradio` items "System", "Light", "Dark", then a `menuitem` "Sign out". The panel is `var(--panel)` with `box-shadow: var(--panel-shadow)`, radius 12 px, 8 px padding, at least 240 px wide. Items are 32 px high with an 8 px radius, and the checked theme uses the ink pill (`var(--ink)`, `var(--on-ink)`).

- [ ] **Step 1: Write the failing tests**

```ts
// apps/web/src/app/people/face-index.spec.ts
it.each([
  ['019aa0c0-0000-7000-8000-000000000003', 0],
  ['019aa0c0-0000-7000-8000-000000000004', 1],
  ['019aa0c0-0000-7000-8000-000000000001', 2],
  ['019aa0c0-0000-7000-8000-000000000002', 3],
])('faceIndex(%s) is %i, every time', (id, expected) => {
  expect([faceIndex(id), faceIndex(id)]).toEqual([expected, expected]);
});
```

```ts
// apps/web/src/app/people/face.spec.ts
async function render(person: { id: string; name: string; image: string | null }, size?: number) {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(Face);
  fixture.componentRef.setInput('person', person);
  if (size !== undefined) fixture.componentRef.setInput('size', size);
  await fixture.whenStable();
  return { fixture, host: fixture.nativeElement as HTMLElement };
}
const drawn = (host: HTMLElement) => host.querySelector('svg')?.getAttribute('data-face');

describe('Face', () => {
  it('draws the face the id picks, in tokens only, named after the person', async () => {
    const { host } = await render(ANNA.user);
    expect(drawn(host)).toBe('3');
    expect(host.innerHTML).toContain('var(--face-3');
    expect(host.innerHTML).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect([host.getAttribute('role'), host.getAttribute('aria-label')]).toEqual(['img', 'Anna K.']);
    expect(drawn((await render({ ...ANNA.user, id: '019aa0c0-0000-7000-8000-000000000002' })).host)).toBe('4');
  });
  it('is 22 px unless told otherwise', async () => {
    expect((await render(ANNA.user)).host.querySelector('svg')?.getAttribute('width')).toBe('22');
    expect((await render(ANNA.user, 30)).host.querySelector('svg')?.getAttribute('width')).toBe('30');
  });
  it('shows the photo when there is one, and the drawing when the photo fails', async () => {
    const { fixture, host } = await render({ ...ANNA.user, image: 'https://photos.example.com/anna.png' });
    const photo = host.querySelector('img');
    expect([photo?.getAttribute('src'), photo?.getAttribute('referrerpolicy'), photo?.getAttribute('alt')]).toEqual(['https://photos.example.com/anna.png', 'no-referrer', '']);
    expect(host.querySelector('svg')).toBeNull();
    photo?.dispatchEvent(new Event('error'));
    await fixture.whenStable();
    expect(host.querySelector('img')).toBeNull();
    expect(drawn(host)).toBe('3');
  });
});
```

```ts
// apps/web/src/app/shell/user-menu.spec.ts
// The CDK renders the menu in an overlay outside the component, so it is looked up in the document.
const menu = () => document.querySelector<HTMLElement>('[role="menu"]');
const items = () => [...(menu()?.querySelectorAll<HTMLElement>('[role="menuitemradio"], [role="menuitem"]') ?? [])];
const press = (target: Element | undefined, key: string, keyCode: number) =>
  target?.dispatchEvent(new KeyboardEvent('keydown', { key, keyCode, bubbles: true, cancelable: true }));

async function render() {
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  const store = { person: signal(ANNA.user), signOut: vi.fn(() => Promise.resolve()) };
  TestBed.configureTestingModule({ providers: [{ provide: SessionStore, useValue: store }] });
  const fixture = TestBed.createComponent(UserMenu);
  await fixture.whenStable();
  const trigger = (fixture.nativeElement as HTMLElement).querySelector('button') as HTMLButtonElement;
  const settle = () => fixture.whenStable();
  return { store, trigger, settle };
}

describe('UserMenu', () => {
  it('is a face button named after the person', async () => {
    const { trigger } = await render();
    expect(['aria-label', 'aria-haspopup', 'aria-expanded'].map((name) => trigger.getAttribute(name))).toEqual(['Signed in as Anna K.', 'menu', 'false']);
    expect(trigger.querySelector('app-face')).not.toBeNull();
    expect(menu()).toBeNull();
  });
  it('opens with the name, the email, the theme and sign out', async () => {
    const { trigger, settle } = await render();
    trigger.click();
    await settle();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(menu()?.textContent).toContain('Anna K.');
    expect(menu()?.textContent).toContain('anna@example.com');
    expect(menu()?.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('Theme');
    expect(items().map((item) => [item.getAttribute('role'), item.textContent?.trim(), item.getAttribute('aria-checked')])).toEqual([
      ['menuitemradio', 'System', 'true'],
      ['menuitemradio', 'Light', 'false'],
      ['menuitemradio', 'Dark', 'false'],
      ['menuitem', 'Sign out', null],
    ]);
  });
  it('changes the theme and signs out', async () => {
    const { store, trigger, settle } = await render();
    trigger.click();
    await settle();
    items()[2]?.click();
    await settle();
    expect(TestBed.inject(ThemeService).choice()).toBe('dark');
    if (!menu()) trigger.click();
    await settle();
    items()[3]?.click();
    await settle();
    expect(store.signOut).toHaveBeenCalledOnce();
  });
  it('moves with the arrow keys, closes on Escape and gives focus back to the button', async () => {
    const { trigger, settle } = await render();
    trigger.click();
    await settle();
    const [first, second] = items();
    first?.focus();
    press(first, 'ArrowDown', 40);
    await settle();
    expect(document.activeElement).toBe(second);
    press(second, 'Escape', 27);
    await settle();
    expect(menu()).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  });
  it.each([
    ['Enter', 13],
    [' ', 32],
  ] as const)('opens with %j on the first item', async (key, keyCode) => {
    const { trigger, settle } = await render();
    trigger.focus();
    press(trigger, key, keyCode);
    await settle();
    expect(document.activeElement).toBe(items()[0]);
  });
  it('picks a theme with Space and stays open, with Enter and closes', async () => {
    const { trigger, settle } = await render();
    trigger.focus();
    press(trigger, 'Enter', 13);
    await settle();
    press(items()[1], ' ', 32);
    await settle();
    expect([TestBed.inject(ThemeService).choice(), menu() !== null]).toEqual(['light', true]);
    press(items()[2], 'Enter', 13);
    await settle();
    expect([TestBed.inject(ThemeService).choice(), menu(), document.activeElement]).toEqual(['dark', null, trigger]);
  });
});
```

Rewrite `top-bar.spec.ts`. Remove all four theme tests that live there (`offers three themes with the current one checked`, `changes the theme when a person picks one`, `moves and selects with the arrow keys, wrapping around`, `keeps one tab stop, on the checked radio`): the user menu spec above replaces them. Keep `shows the wordmark` on the new `render`, and add the two new tests. The whole file:

```ts
// apps/web/src/app/shell/top-bar.spec.ts
async function render(person: Me['user'] | null) {
  TestBed.configureTestingModule({ providers: [{ provide: SessionStore, useValue: { person: signal(person), signOut: () => Promise.resolve() } }] });
  const fixture = TestBed.createComponent(TopBar);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('TopBar', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });
  it('shows the wordmark', async () => {
    expect((await render(null)).textContent).toContain('wilco');
  });
  it('has no user menu and no theme control when nobody is signed in', async () => {
    const el = await render(null);
    expect([el.querySelector('app-user-menu'), el.querySelector('[role="radiogroup"]')]).toEqual([null, null]);
  });
  it('shows the user menu to a signed-in person', async () => {
    expect((await render(ANNA.user)).querySelector('app-user-menu button[aria-haspopup="menu"]')).not.toBeNull();
  });
});
```

Add to `scripts/tokens.test.mjs`, after the existing loop:

```js
const faces = ['anna', 'piotr', 'jan', 'tom']; // the people drawings; the customer drawing is not a person's face

for (const [file, selector] of [
  ['board-light.html', ':root {'],
  ['board-dark.html', ":root[data-theme='dark']"],
  ['board-dark.html', ":root:not([data-theme='light'])"],
]) {
  test(`face tokens in ${selector} match ${file}`, () => {
    const actual = declarations(selector);
    const mockup = mockupTokens(file);
    faces.forEach((name, index) => {
      for (const part of ['', '-ink', '-shade']) {
        const expected = mockup[`--face-${name}${part}`];
        const token = `--face-${index + 1}${part}`;
        if (expected === undefined) assert.ok(!(token in actual), `${token} has no value in the mockup`);
        else assert.ok(token in actual && same(actual[token], expected), `${token} should be ${expected}, is ${actual[token]}`);
      }
    });
    assert.ok(!Object.keys(actual).some((name) => name.startsWith('--face-5')), 'there is no fifth face');
  });
}
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web add @angular/cdk@22.3.0 @angular/forms@22.3.0 --save-exact && pnpm run test:tokens; pnpm --filter @wilco/web test`
Expected: both packages install, and the tests FAIL: the face tokens are missing and the new modules do not exist. `@angular/forms` is named because `@angular/cdk` 22.3.0 has a non-optional peer on it and pnpm would otherwise put it into the lockfile only. No file imports it. pnpm prints a peer warning about `@emnapi/core` and `@emnapi/runtime`: it is there on the milestone 1 tree too and is no reason to stop.

- [ ] **Step 3: Add the face tokens and implement `faceIndex` and `Face`**

The hash is FNV-1a over the id's UTF-16 code units, which the signature does not determine:

```ts
export function faceIndex(id: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % 4;
}
```

The drawing shown is number `faceIndex(person.id) + 1`. The `avatar` field is not read (decision 17).

- [ ] **Step 4: Implement `UserMenu` and put it into `TopBar`**

Build the menu on `@angular/cdk/menu`, as `web-snippets/apps/web/src/app/shell/user-menu.ts` and `user-menu.html` do. The trigger is the button with `[cdkMenuTriggerFor]="menu"` and `[cdkMenuPosition]="positions"` (`CdkMenuTrigger`, which sets `aria-haspopup="menu"` and `aria-expanded` itself). The panel is a `<div cdkMenu>` (`CdkMenu`) inside `<ng-template #menu>`. The theme options sit in a `<div cdkMenuGroup aria-label="Theme">` (`CdkMenuGroup`) as buttons with `cdkMenuItemRadio`, `[cdkMenuItemChecked]` and `(cdkMenuItemTriggered)` (`CdkMenuItemRadio`), and "Sign out" is a button with `cdkMenuItem` and `(cdkMenuItemTriggered)` (`CdkMenuItem`). `positions` puts the panel under the button with the right edges aligned and 8 px between them, or above it when there is no room below: `[{ originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 8 }, { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -8 }]`. The overlay loads its own structural CSS, so no CDK stylesheet is imported. Observed in the web check: Enter and Space on the trigger open the menu with focus on the first item, the arrow keys move and wrap, Escape closes and returns focus to the trigger, Tab closes, Space on a theme picks it and keeps the menu open, Enter picks it and closes. Hand-roll none of this. In `TopBar`, remove the theme radio group with its key handling and render `<app-user-menu />` on the right when `SessionStore.person()` is set. The button has no border and no background. The trigger and the menu items take their focus ring from the shared `.focus-ring` class in `src/styles.css`, in place of the snippet's own `:focus-visible` rules.

- [ ] **Step 5: Run the tests, the linter and the build**

Run: `pnpm run test:tokens && pnpm --filter @wilco/web test && pnpm --filter @wilco/web lint && pnpm --filter @wilco/web typecheck && pnpm --filter @wilco/web build && pnpm run format:check`
Expected: all pass.

- [ ] **Step 6: Look at it**

Start the database, migrate, and start both servers, the last two each in its own terminal. The base URL must be the dev server's, or every change is refused for its origin:

```bash
docker compose up -d --wait db
MIGRATION_DATABASE_URL=postgres://wilco_migrator:wilco_migrator@localhost:54320/wilco pnpm --filter @wilco/api migrate
DATABASE_URL=postgres://wilco_app:wilco_app@localhost:54320/wilco WILCO_BASE_URL=http://localhost:4200 BETTER_AUTH_SECRET=dev-only-secret-change-me-dev-only-secret ALLOWED_EMAIL_DOMAINS=example.com OWNER_EMAIL=anna@example.com DEV_SIGN_IN=true pnpm --filter @wilco/api start
pnpm --filter @wilco/web start
```

Open `http://localhost:4200` and sign in as `anna@example.com`, name `Anna K.`. Take a screenshot of the top bar with the menu closed and with it open, in light and in dark. Compare the face button with the face at the top right of `docs/design/beacon/board-light.png` and `board-dark.png` (30 px, round, same drawing style and colours), and the checked theme item with the selected pill at the top left. Sign in as more people at `example.com` (different addresses, a handful at most) until all four drawings have appeared, and screenshot each. Still signed in, open `http://localhost:4200/nothing-here`: the not-found page shows the user menu as well. With the keyboard alone: Tab to the face button, open it with Enter and again with Space, move with the arrow keys, change the theme, close with Escape and see focus return to the button, then choose "Sign out" and land on `/sign-in`. Then stop both servers and look at the built app, because only the API sends the Content-Security-Policy: run `docker compose up --build -d --wait`, open `http://localhost:3000` with the browser console open, sign in, open the menu and change the theme. The browser console must show no CSP violation. Finish with `docker compose down`. Report what was checked and attach the screenshots.

- [ ] **Step 7: Checkpoint**

Files: `apps/web/**`, `scripts/tokens.test.mjs`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` if pnpm changed it. Suggested message: `feat(web): add the face and the user menu`.

---

### Task 11: Smoke test, CI, README and spec

**Files:**
- Modify: `scripts/smoke.sh`, `docker-compose.yml` (the comment at the top), `README.md`, `docs/superpowers/specs/2026-11-19-wilco-design.md`
- Modify only if Step 3 shows the need: `scripts/ci.sh`

**Interfaces:**
- Consumes: the compose stack with the settings of Task 1, `POST /api/auth/dev/sign-in`, `GET /api/v1/me`, `pnpm run ci`.
- Produces: a smoke test that proves sign-in and the first Owner on the built image.

- [ ] **Step 1: Extend `scripts/smoke.sh`**

After the existing checks and before `smoke ok`, in the style of the lines that are there (`[[ ... ]] || fail '...'`), with a cookie jar that `cleanup` removes (`rm -f "${jar:-}"`):

```bash
jar=$(mktemp)
[[ $(curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/api/v1/me) == 401 ]] || fail '/api/v1/me answers without a session'
curl -fsS -o /dev/null -c "$jar" -H 'content-type: application/json' -d '{"email":"anna@example.com","name":"Anna K."}' http://localhost:3000/api/auth/dev/sign-in || fail 'the development sign-in does not work'
[[ $(curl -fsS -b "$jar" http://localhost:3000/api/v1/me) == *'"organisationRole":"Owner"'* ]] || fail '/api/v1/me is not Owner'
[[ $(curl -s -o /dev/null -w '%{http_code}' -b "$jar" -X POST http://localhost:3000/api/auth/sign-out) == 403 ]] || fail 'a sign-out without an origin is not refused'
[[ $(curl -fsS http://localhost:3000/sign-in) == *'<app-root'* ]] || fail '/sign-in does not serve the web app'
```

The sign-out line sends no `Origin`, which must be refused. In `docker-compose.yml`, extend the comment at the top: this is a development setup, the development sign-in is on, `anna@example.com` becomes Owner, and a real deployment sets its own values and runs in production mode, where the development sign-in is refused.

- [ ] **Step 2: Run the smoke test from a clean state and from an existing one**

Run: `docker compose down -v && ./scripts/smoke.sh && ./scripts/smoke.sh`
Expected: `smoke ok` twice. The second run signs in a person who already exists.

- [ ] **Step 3: Run CI and prove the new gates**

Run: `docker compose down -v && pnpm run ci; echo "exit=$?"`
Expected: `exit=0` with `scripts/ci.sh` unchanged. Its last step builds the image, so the run takes longer than the tests alone. If a step fails because of this milestone (for example the contracts package must be built before the API's tests), fix the script and say so in the report.
Then, one at a time, make each change, run `pnpm run ci`, expect a non-zero exit, and undo it: add a column to `0002_auth.ts` without regenerating types (types verify); remove `revoke update, delete, truncate on audit_log` from `0002_auth.ts` (the append-only test); add `POST /update-user` to the allowlist (the route probe); change `--face-3` in `tokens.css` (token test). Report the four results.

- [ ] **Step 4: Write the README section**

Extend the README's existing "Settings" table with the variables of Task 1 (name, whether required, what it is for, one example each, no real values). Add "Sign-in" after "Run it", with: how to create Google OAuth credentials (an OAuth client of type "Web application" in the Google Cloud console, with the authorised redirect URI `<WILCO_BASE_URL>/api/auth/callback/google`), and that only accounts whose Google Workspace domain is in `ALLOWED_EMAIL_DOMAINS` get in, so a personal Google account is refused even when its address matches; the first Owner (`OWNER_EMAIL`, at first sign-in) and that everyone else from an allowed domain becomes a Member; the development sign-in (what it is for, that `docker compose up` has it on with `anna@example.com` as Owner, and that the process refuses to start with it in production mode because it lets anyone in an allowed domain sign in without proof); the proxy setting (`TRUSTED_PROXIES`, and that without it the address in the audit log is the proxy's). In "Develop", add the settings the API needs when started by hand, with `WILCO_BASE_URL=http://localhost:4200` for the Angular dev server, as one copyable command.

- [ ] **Step 5: Follow the README**

On a copy of the working tree without `node_modules`, `dist` and `.angular` (no `git stash`, no `git clean`), run the "Run it" and "Develop" commands exactly as written and sign in through the development sign-in both ways (port 3000 from compose, port 4200 from the dev server).
Expected: both work without a step that is missing from the README.

- [ ] **Step 6: Update the spec**

In section 9, "Sign-in": name the settings where the text describes them (`ALLOWED_EMAIL_DOMAINS`, `OWNER_EMAIL`, `DEV_SIGN_IN`, `WILCO_BASE_URL`, `TRUSTED_PROXIES`, `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`), and say that the development sign-in accepts any name for an address in an allowed domain. In section 9, "Enforcement": write `defineAbilityFor(caller, bindings)`. In section 19, mark as settled: Better Auth is wired with a thin wrapper of our own, the environment variable names are those in the README, and there are four drawn faces for people, picked by a hash of the user id. Change nothing else, and keep each paragraph on one line.

- [ ] **Step 7: Checkpoint**

Files: `scripts/smoke.sh`, `docker-compose.yml`, `README.md`, `docs/superpowers/specs/2026-11-19-wilco-design.md`, and `scripts/ci.sh` if it changed. Suggested message: `docs: describe sign-in and extend the smoke test`.

---

## Done for this milestone

- `docker compose down -v && ./scripts/smoke.sh` prints `smoke ok`: on the built image a person signs in through the development sign-in, `/api/v1/me` shows `Owner`, and a sign-out without an origin is refused.
- `pnpm run ci` exits 0, and each of its four new gates was seen to fail when it should.
- The API refuses to start without allowed domains, a named Owner, a base URL, a strong secret and at least one sign-in method, and with the development sign-in in production mode, and none of its messages prints a value.
- The application role cannot update, delete or truncate `audit_log`, the trigger stops the table's owner, the application role cannot delete a person, and the API refuses to start as a role that could change `audit_log`.
- Every Better Auth route outside the allowlist answers 404 to a signed-in person, proved by enumerating the routes of the installed version, and no Google token is left in the `account` table.
- An account whose hosted domain is not allowed, or missing, is turned away and logged without its address. A disabled person loses access at once and cannot sign in again. The organisation cannot lose its last active Owner, also when two Owners act at the same moment.
- Each sign-in, rejected sign-in, sign-out, role change, disable and enable has its `audit_log` entry, read back by a test.
- The sign-in page, the face and the user menu were checked on screenshots in light and dark against the Beacon mockups, and the menu works with the keyboard alone.
- The README's "Sign-in" section was followed on a clean copy, and section 9 of the spec names the settings.

## As built (2026-11-20)

Where the code departs from this plan, one line each:

- Task 0 was added to the milestone before it started: error bodies keep their deliberate codes, `finishApp` registers the final 404 handler after `app.init()`, and in review the error filter was widened so that every unexpected error, not only an `HttpException`, answers the generic 500 and is logged on the server.
- Task 8's test that expected `[403, 409]` now expects `[200, 403]`: the caller's rights are read again under the organisation lock, so the `MembershipService` methods take no ability parameter and build the ability themselves.
- `SessionStore.signOut()` returns a boolean (false when the server did not confirm), and the user menu shows "Could not sign out. Try again." on false.
- `SessionClient.me()` returns `Me | null | 'error'`, and the store has a `status` (`loading`, `ready`, `signedOut`, `error`); an error leads to `/sign-in?error=server_error` with a "Try again" button.
- `allowed(ability, action, taggedSubject)` is the only way services ask the ability, and a source-scan test forbids `.can(` and `.cannot(` outside the ability files.
- The theme items of the user menu are `div` hosts (`cdkMenuItemRadio`), so Space keeps the menu open in a real browser, and the menu is loaded lazily with `@defer (on immediate)`.
- The face uses a photo only when its address starts with `https://`.
- `OWNER_EMAIL` makes the named person Owner at a sign-in (the first or a later one) only when the organisation has no active Owner, so a deliberate demotion stands and a first sign-in beside another active Owner gives Member; the comparison accepts only a plain ASCII address.
- Final fix wave: requests to `/api/auth` carry at most 16 kB of body (413 before Better Auth reads it; a chunked body is counted as it arrives).
- Final fix wave: `GET /api/auth/get-session` is closed (the web app reads `/api/v1/me`); Better Auth's error redirects go to `/sign-in` (`onAPIError.errorURL`); the Google sign-in start allows 20 per 10 seconds per address.
- Final fix wave: in production `loadConfig` refuses the example secrets and database passwords this repository publishes, and in any environment `DEV_SIGN_IN=true` with an `https` base URL; the cookie test for an `https` base URL runs with Google only.
- Final fix wave: a missing file (a path whose last segment has an extension) gets the JSON 404 instead of `index.html`; the body fills the viewport; the user menu's `@defer` has an `@error` block with a plain "Sign out" button; the sign-in page disables its buttons and sets `aria-busy` on the form while a request is on its way.
