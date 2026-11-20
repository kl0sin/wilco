# wilco

wilco is an open-source issue tracker that a team hosts itself and uses instead of Jira. The plan is Scrum and Kanban boards, a backlog with sprints, a small service desk with a public request form, a complete change history, and an MCP server so that the AI assistant a person already uses can do everyday issue work as that person. It is at an early stage: people sign in, create projects and work on issues whose every change is kept, but there are no boards, backlog or comments yet.

## What is here today

The repository holds the NestJS API, the Angular web app and the PostgreSQL setup. There are health endpoints (`/healthz` and `/readyz`), database migrations, a container image and CI. People sign in with Google or, in development, with the development sign-in, and have an organisation role (see [Sign-in](#sign-in)).

A person signs in, creates a project from the software or the simple template, adds issues from the issue list, and edits and moves them on the issue page, and every change is kept in the issue's history with who, how and when. The web app's pages are the project list (`/`), a new project (`/projects/new`), a project's issue list (`/projects/<key>`), the issue page (`/issues/<key>`), the sign-in page and a status page (`/status`). The API for them is under `/api/v1/projects` and `/api/v1/issues`. There are no boards, backlog, comments or MCP yet. The roadmap is in section 16 of [the design](docs/superpowers/specs/2026-11-19-wilco-design.md).

## Run it

You need Docker with Compose.

```sh
docker compose up
```

This builds one image, runs the migrations once as a separate database role, and starts the app. Open http://localhost:3000. Check that it is ready at http://localhost:3000/readyz. In this setup anyone who reaches the port can sign in with any address in an allowed domain, without proof: see [Sign-in](#sign-in).

The compose file is a development setup. Every password in it and in `docker/postgres/init.sql` is an example value. A real deployment sets its own. Compose publishes its ports on loopback only (`127.0.0.1`); a public instance sits behind a reverse proxy with its own settings.

There are two database roles. `wilco_migrator` owns the tables and runs the migrations. `wilco_app` is what the running API uses, and it cannot change the schema. The API refuses to start as a role that can.

PostgreSQL is published on host port 54320, on loopback only. `docker/postgres/init.sql` runs only when the data volume is empty. After you change it, recreate the volume with `docker compose down -v`, which deletes the data.

To build and check the whole stack in one go, run `./scripts/smoke.sh`. It prints `smoke ok` when the stack builds, starts and answers, and a person signs in through the development sign-in as `anna@example.com` and is Owner. It needs `curl` and a free port 3000, and it ends with `docker compose down`, which also stops a running `db`.

The stack and the development API below both use port 3000. Stop one before starting the other.

## Sign-in

People sign in with Google, or with the development sign-in where it is on. Better Auth runs inside the API at `/api/auth`. There are no passwords.

**The compose file is a development setup.** The development sign-in is on and `NODE_ENV` is `development`, so anyone who can reach port 3000 can post `anna@example.com` (the configured `OWNER_EMAIL`) to the development sign-in and become Owner. That is why compose publishes its ports on loopback only. A real deployment replaces the example passwords of the two database roles and sets its own `DATABASE_URL` and `MIGRATION_DATABASE_URL` (the connection string of the migrate command, which embeds the migration role's password), sets `NODE_ENV=production` (the API then refuses to start with `DEV_SIGN_IN=true`), `WILCO_BASE_URL` with `https`, its own `BETTER_AUTH_SECRET` of at least 32 characters, its own `ALLOWED_EMAIL_DOMAINS` and `OWNER_EMAIL`, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and runs behind a reverse proxy with `TRUSTED_PROXIES` set to match it.

With `NODE_ENV=production` the API also refuses every example secret this repository publishes (in the compose file, this README and the test settings) as `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_SECRET` or the password in `DATABASE_URL`, and in any environment it refuses `DEV_SIGN_IN=true` together with an `https` `WILCO_BASE_URL`, because an `https` address marks a real host.

### Google

In the Google Cloud console, create an OAuth client of type "Web application" with the authorised redirect URI `<WILCO_BASE_URL>/api/auth/callback/google`, for example `https://wilco.example.com/api/auth/callback/google`. Put its client id and secret in `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

Only accounts whose Google Workspace domain (the hosted-domain claim) is in `ALLOWED_EMAIL_DOMAINS` get in. A personal Google account is refused even when its address ends with an allowed domain. A refused attempt is logged with its domain, never its address. wilco keeps no Google token after sign-in.

### Who gets in, and with which role

The person named in `OWNER_EMAIL` becomes Owner at their first sign-in on a new organisation, and is raised again at a later sign-in only when the organisation has no active Owner. An Owner can demote them while another active Owner exists, and the demotion stands; when every Owner has been disabled or demoted, signing in as the named person is the way back in, as long as that person is not disabled and their domain is still in `ALLOWED_EMAIL_DOMAINS`. A named person who signs in for the first time while another active Owner exists becomes a Member. Everyone else from an allowed domain becomes a Member at their first sign-in. A disabled person cannot sign in again.

- **Owner**: everything below, in every project, and the only role that can make someone Owner, change an Owner's role, or disable or enable an Owner.
- **Admin**: everything a Member does, creates projects, changes the roles of Members and Admins, and disables and enables them. Never an Owner.
- **Member**: lists people, sees the projects and creates, edits and moves their issues.

Nobody can disable themselves, and the organisation always keeps at least one active Owner. Disabling a person ends their sessions at once.

There is no people screen yet. The people API is there (`GET /api/v1/users`, `PATCH /api/v1/users/:id/role`, `POST /api/v1/users/:id/disable` and `POST /api/v1/users/:id/enable`). The screen for it does not exist yet. A change through the people API, and a sign-out, must come from the origin of `WILCO_BASE_URL`.

### The development sign-in

`DEV_SIGN_IN=true` adds `POST /api/auth/dev/sign-in`, which takes `{"email": "...", "name": "..."}` and signs that person in without any proof, for any name and any address in an allowed domain. It is for local work and automated tests. `docker compose up` has it on, with `anna@example.com` as Owner: open http://localhost:3000 and use the form on the sign-in page. The API refuses to start with it when `NODE_ENV=production`, because it lets anyone in an allowed domain sign in as anyone.

### Behind a proxy

`TRUSTED_PROXIES` names the proxies in front of the API, as a hop count or a list such as `loopback, 10.0.0.0/8`. The client address in the audit log and for the sign-in rate limit is taken from `X-Forwarded-For` only through those. Without it, the address is the socket's, so behind a proxy every entry shows the proxy's address. The sign-in rate limit (20 Google sign-in starts per 10 seconds per address, kept in memory per process) then counts everyone behind the proxy as one address. A hop count must equal the real number of proxies: a larger count lets a client choose its own address through `X-Forwarded-For`.

### What the API refuses

Besides missing or wrong settings, the API refuses to start when any of these is set in its environment:

- `MIGRATION_DATABASE_URL`: the migration role's credentials stay with the migrate command.
- `BETTER_AUTH_SECRETS`: Better Auth reads it on its own and it would replace `BETTER_AUTH_SECRET`.
- `BETTER_AUTH_TRUSTED_ORIGINS`: Better Auth reads it on its own and it would add origins past `WILCO_BASE_URL`.
- `BETTER_AUTH_TELEMETRY_ENDPOINT`: Better Auth reads it on its own and it would let telemetry send.

### The audit log

The `audit_log` table records sign-ins, rejected sign-ins, sign-outs, role changes, disables and enables, project creations, with who, when, from which address and with which outcome, and refusals for lack of permission. People appear only by id, never by address or name. It is append-only: the application role cannot update, delete or truncate it, a trigger refuses the same to the table's owner, and the API refuses to start as a role that could change it. Whoever controls the database (the table's owner or a superuser) can still disable the trigger; only a signed export stored elsewhere would close that, and it is deferred.

### Known limits

- Every member sees every member's email address in the people list (`GET /api/v1/users`), which the assignee picker on the issue page uses.
- An `https:` image in a description is loaded from its host by every reader's browser (the Content-Security-Policy allows `img-src https:`), so whoever writes a description can see the readers' IP addresses and when they read it. wilco does not proxy remote images yet.
- A sign-in should not be relied on beyond seven days. Renewal while using the app is not implemented, and how long a session really lasts was not measured. When a session ends while the app is open, the next request sends the person to the sign-in page and back to the same page afterwards. A description being written is kept in the browser tab until it is saved or cancelled; other unsaved input (a title or labels being edited, a move's note, the new-project form) is lost.
- Better Auth prints unexpected errors in its own routes to the console, with the whole error. A database error's detail can echo an email address, so treat the API's console logs as personal data.
- Google sign-in has never been tried against real Google, only against a stubbed token endpoint in the tests.
- A request to `/api/auth` may carry at most 16 kB of body. A larger one is answered with the JSON 413 before Better Auth reads it; wilco's own routes under `/api/v1` keep their limit of 100 kB.

## Develop

You need Docker, Node 24.15 or newer (`.nvmrc` holds `24`) and pnpm 12.4.1. `corepack enable` gives you the pnpm version pinned in `package.json`.

```sh
corepack enable
pnpm install
pnpm --filter @wilco/contracts build
docker compose up -d --wait db
```

`pnpm build` builds every package, so it can replace the third command. Now apply the migrations as the migration role:

```sh
MIGRATION_DATABASE_URL=postgres://wilco_migrator:wilco_migrator@localhost:54320/wilco pnpm --filter @wilco/api migrate
```

Start the API on port 3000 as the application role, with the development sign-in on. `WILCO_BASE_URL` is the dev server's address, because the browser talks to the API through it:

```sh
DATABASE_URL=postgres://wilco_app:wilco_app@localhost:54320/wilco WILCO_BASE_URL=http://localhost:4200 BETTER_AUTH_SECRET=dev-only-secret-change-me-dev-only-secret ALLOWED_EMAIL_DOMAINS=example.com OWNER_EMAIL=anna@example.com DEV_SIGN_IN=true pnpm --filter @wilco/api start
```

In a second terminal, start the web dev server on http://localhost:4200. It proxies `/api`, `/healthz`, `/readyz` and `/mcp` to the API (see `apps/web/proxy.conf.json`). Open it and sign in as `anna@example.com`.

```sh
pnpm --filter @wilco/web start
```

The database types in `apps/api/src/db/db.types.ts` are generated from the migrated database and committed. After a migration changes the schema, regenerate them with the migration role, then check them:

```sh
DATABASE_URL=postgres://wilco_migrator:wilco_migrator@localhost:54320/wilco pnpm --filter @wilco/api db:types
DATABASE_URL=postgres://wilco_migrator:wilco_migrator@localhost:54320/wilco pnpm --filter @wilco/api db:types:verify
```

`pnpm run ci` runs everything CI runs: install, format, build, lint, type checks, tests, the generated types check, the image build and the end-to-end flow. It starts the `db` container and leaves it running, and like `pnpm run e2e` below it needs a free port 3000 and stops the `app` container at the end. The API's e2e tests (`pnpm --filter @wilco/api test:e2e`) and `pnpm run ci` wipe the database `wilco_test`.

```sh
pnpm run ci
```

### End-to-end test

`pnpm run e2e` builds and starts the compose stack, signs in as `anna@example.com` through the development sign-in, creates a project named Fleet with a new key every run (the development database keeps them, and nothing deletes a project), adds an issue, edits it, moves it to Closed and reads its activity, with an accessibility check (axe, WCAG 2.2 AA) on every page it visits in light and in dark. It stops the `app` container at the end, while the database keeps running with its data. It needs Docker and a free port 3000, so stop a development API first.

```sh
pnpm run e2e
```

The first run downloads Playwright's Chromium. On Linux, install the browser's system libraries once with `pnpm --filter @wilco/e2e exec playwright install --with-deps --only-shell chromium`. To use an installed Google Chrome instead, which skips the download, set `WILCO_E2E_CHANNEL=chrome`: `WILCO_E2E_CHANNEL=chrome pnpm run e2e`, and the same for `pnpm run ci`.

The flow needs `anna@example.com` to be an Owner or Admin. That holds on a new database, and on a kept one unless another active Owner demoted her; then that Owner raises her again through the people API (`PATCH /api/v1/users/:id/role`), since there is no people screen yet.

## Settings

| Variable                      | Used by         | Meaning                                                                                                                                                                                                            |
| ----------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`                | API             | PostgreSQL URL of the application role. Required                                                                                                                                                                   |
| `PORT`                        | API             | Port to listen on, 1 to 65535. Default 3000                                                                                                                                                                        |
| `NODE_ENV`                    | API             | `development`, `test` or `production`. Default `development`; `test` turns the logger off                                                                                                                          |
| `WEB_DIST`                    | API             | Directory with the built web app (it must contain `index.html`). When unset, the API serves no web app                                                                                                             |
| `MIGRATION_DATABASE_URL`      | migrate command | PostgreSQL URL of the migration role. The API refuses to start when it is set                                                                                                                                      |
| `APP_DB_ROLE`                 | migrate command | The role that migrations grant table access to. Default `wilco_app`                                                                                                                                                |
| `TEST_DATABASE_URL`           | tests           | Application role URL for the test database. Default `postgres://wilco_app:wilco_app@localhost:54320/wilco_test`                                                                                                    |
| `TEST_MIGRATION_DATABASE_URL` | tests           | Migration role URL for the test database. Default `postgres://wilco_migrator:wilco_migrator@localhost:54320/wilco_test`                                                                                            |
| `WILCO_BASE_URL`              | API             | The address people open, as an origin with no path. Used for sign-in callbacks and the origin check. Must be `https` when `NODE_ENV=production`. Required. Example `https://wilco.example.com`                     |
| `BETTER_AUTH_SECRET`          | API             | Signs the session cookies. At least 32 characters, not Better Auth's public default, and in production not an example value from this repository. Required. Example: the output of `openssl rand -base64 32`       |
| `ALLOWED_EMAIL_DOMAINS`       | API             | Comma-separated domains whose people may sign in. Required. Example `example.com,example.org`                                                                                                                      |
| `OWNER_EMAIL`                 | API             | The person who becomes Owner at first sign-in on a new organisation, and again at a later sign-in only when the organisation has no active Owner. Its domain must be allowed. Required. Example `anna@example.com` |
| `GOOGLE_CLIENT_ID`            | API             | Google OAuth client id. Set with `GOOGLE_CLIENT_SECRET`, or neither. Example `1234567890-abc.apps.googleusercontent.com`                                                                                           |
| `GOOGLE_CLIENT_SECRET`        | API             | Google OAuth client secret. Set with `GOOGLE_CLIENT_ID`, or neither. Example `GOCSPX-example`                                                                                                                      |
| `DEV_SIGN_IN`                 | API             | `true` turns on the development sign-in. Refused when `NODE_ENV=production` or with an `https` `WILCO_BASE_URL`. Default `false`. Example `true`                                                                   |
| `TRUSTED_PROXIES`             | API             | Which proxies to take the client address from: a hop count, or a list of `loopback`, `linklocal`, `uniquelocal`, addresses and CIDR ranges. Default: none. Example `loopback`                                      |

For the API and the migrate command, an empty value counts as unset. At least one sign-in method must be on: `DEV_SIGN_IN=true`, or both Google settings.

## Design

- [The product design](docs/superpowers/specs/2026-11-19-wilco-design.md)
- [The implementation plans](docs/superpowers/plans/)
- [The Beacon mockups](docs/design/beacon/)

## Licence

The licence has not been chosen yet.
