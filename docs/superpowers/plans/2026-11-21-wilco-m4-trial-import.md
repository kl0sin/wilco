# wilco Milestone 4 (Trial import from Jira) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An operator runs `pnpm --filter @wilco/api import:jira -- --site https://<site>.atlassian.net --project FLT --as <email>` with a Jira API token in the environment, and one Jira Cloud project's issues and their history land in an existing wilco project of the same key on a development instance: keys, numbers, dates and authors kept, every raw Jira response kept in a folder outside the database, every value that could not be mapped named in a findings report, and a second run writing nothing twice. The trial's purpose is to learn whether `issue_event`'s provisional columns are enough (spec section 13), so the report's last section is what looked wrong in `issue_event`, and the milestone ends with a findings template the owner fills from a real run.

**Architecture:** The command has two phases that never overlap. **Fetch** (network, no database writes): `import/jira-site.ts` checks the site address, sends Basic auth built from `JIRA_EMAIL` and `JIRA_API_TOKEN`, calls `GET /rest/api/3/myself`, pages through `GET /rest/api/3/search/jql` by `nextPageToken`, then pages each issue's `GET /rest/api/3/issue/{id}/changelog` by `startAt`, and writes every response body, as received with Jira's `emailAddress` values blanked, to its own file in a run folder (`~/.wilco-import/<KEY>-<stamp>-<hex>/` by default: outside the repository, the Docker build context and git). **Import** (database, no network): the run folder is read back, every Jira account is matched by display name to a wilco person or given a disabled placeholder (`people/placeholder-users.ts`), each issue and its changelog go through a pure mapper (`import/jira-mapper.ts`, with the pure ADF converter `import/adf-markdown.ts`) into one `issue` row and its `issue_event` rows, and `issues/issue-import.ts`, the import-specific writer that lives inside the one write path, writes each issue with its history in one transaction under the project lock, idempotent on `(source, external_id)`. Migration `0007_project_importing` adds `project.importing_since` and grants the application role UPDATE on that column by name (decision 7: the M7 plan narrows `project`'s grants); while it is set `IssueService.create` refuses new issues. The run is recorded in `audit_log` as `jira_imported` with counts only. `--replay <run folder>` runs the import phase again from the stored files, so the mapping can be reworked without calling Jira. Tests use a fake Jira (`test/support/fake-jira.ts`, a `node:http` server on the loopback address) serving invented fixtures, with page tokens, a 401 and a 429.

**Tech Stack:** everything milestones 1, 2, 3, 5 and 6 use. No new dependency: `node:http`, `node:util` `parseArgs`, `node:crypto`, `node:fs/promises` and the global `fetch` of Node 24 are enough, and the API already has classic `zod` for parsing what Jira sends.

**Spec:** `docs/superpowers/specs/2026-11-19-wilco-design.md`, sections 6 (one write path, text), 7 (data model, the `source`/`external_id` rule and the meta rule), 8 (`issue_event`, `audit_log`), 13 (import from Jira), 14 (configuration, migrations), 17 (milestone 4) and 20.

**What this plan rests on:** `/path/to/wilco/.superpowers/research/m4/jira-cloud-facts.md` (cited as "facts §N"): the Jira Cloud REST API v3 as public Atlassian documentation describes it, read on 2026-11-21, with the parts marked [convention] being the hypotheses this trial tests. There is no decisions file for this milestone: every choice the spec leaves open is a numbered decision below, with the default that applies until the owner rules. `.superpowers/` is not tracked by git: the controller makes sure the facts file is reachable from the tree the implementer works in.

**Hard rule for everyone working on this plan:** no real Jira is ever contacted or used. No Atlassian MCP tool, no real site, no real token, no real issue, name or email. The command is developed and tested only against the fake Jira and the invented fixtures (projects Fleet FLT and Harbour HRB, people Anna K., Piotr, Jan S., Tom R.). Public pages on developer.atlassian.com may be read. The first real run is the owner's, on his own machine, after this milestone; its results go into the findings template, never into the repository as data.

**Not run:** nothing in this plan was executed. The listings are the specification of their task, written against the code at `feab6b8` (milestone 6 and the milestone 5 web merged). Where a listing and the code or a library disagree, stop and report instead of bending either. Two library behaviours the plan relies on are pinned by tests rather than checked beforehand: that Node 24's `fetch` with `redirect: 'error'` rejects on a 3xx (Task 9 `refuses to follow a redirect`), and that `parseArgs` with `strict: true` throws on an unknown option such as `--token` (Task 8 `refuses a token on the command line`).

## Global Constraints

- **Commits.** Each task ends with a checkpoint that lists the files and a suggested message. The implementer leaves the tree ready and does not commit; the controller commits on the milestone branch. No `Co-Authored-By` lines and no mention of AI in commit messages. Never push, never merge, never commit on `main`.
- Never hard-wrap prose in any file (README, comments, messages, the report, the template). One paragraph is one line.
- Nothing from a real company goes into the repository: no names, keys, data, site addresses or branding. Fixtures and examples use Fleet (FLT) and Harbour (HRB), the people Anna K., Piotr, Jan S. and Tom R., the hosts `jira.example.net` and `docs.example.net`, and made-up account ids of the shape `712020:<uuid-like>`. The fake token is `fake-jira-token-0000000000000000` and never looks like a real one.
- No `license` field and no `LICENSE` file.
- Node `>=24.15.0`. In this environment start every shell command that runs `node` or `pnpm` with `source ~/.nvm/nvm.sh && nvm use 24 >/dev/null &&`.
- pnpm `12.4.1`. TypeScript `6.0.3` with `strict`, `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. The API is ESM: relative imports end in `.js`.
- No new dependency and no version change.
- Every task leaves the tree formatted (`pnpm exec prettier --write` on the files it created or changed, never on `docs/` except the files a task names) and `pnpm run ci` green.
- **One write path.** Only code under `apps/api/src/issues/` writes `issue` and `issue_event` (`write-path.spec.ts` stays as it is and must keep passing). The import writer is `issues/issue-import.ts`. Import code outside `issues/` reads, maps and fetches; it never writes those tables.
- **History is append-only**, as in M3: no test cleans `issue_event` or `audit_log` rows; a test file starts from `freshDatabase()` (through `startFleet()`).
- **History holds no names.** `issue_event.meta` and `audit_log.details` carry no display name, email address or account id. People are referenced by wilco user id only. The raw Jira bodies, which do carry names, live in the run folder, outside the database and outside git.
- **The token.** The Jira API token is read from `JIRA_API_TOKEN` only, never from a flag, and appears in no output, file, error message, audit entry or database row. Neither does the `Authorization` header or the `JIRA_EMAIL` value. Task 9 scans for all three.
- **Database roles.** The command connects with `DATABASE_URL` as the application role, runs the API's start-up check `assertApplicationRole` on that connection, and refuses to start when `MIGRATION_DATABASE_URL` is set, as the API does. It never holds the migration role's credentials.
- Tests run against the real PostgreSQL from `docker compose up -d --wait db`, in `wilco_test`, one file at a time. No test touches the network beyond `127.0.0.1`: every test file that can reach `fetchProject` (`jira-site.spec.ts`, `import-jira.e2e-spec.ts`, `import-security.e2e-spec.ts`) calls `loopbackOnly()` from `test/support/fake-jira.ts` in its `beforeAll`, which replaces `globalThis.fetch` with one that refuses any host but `127.0.0.1`, `localhost` and `[::1]`, and a site that must never be reached is written with the reserved `.invalid` domain (`https://jira.example.invalid`), so a refusal that regresses fails on DNS instead of reaching a host.
- Classic `zod` (`import * as z from 'zod'`) for parsing Jira's JSON inside `apps/api`; `@wilco/contracts` does not change.
- Local ports: API 3000, PostgreSQL 54320. The fake Jira listens on a spare port of `127.0.0.1`.

## Review Focus

Each line names a condition the spec or the brief implies and the tests that pin it.

1. The token or the account email leaks: into stdout, stderr, the report, a raw file, an audit entry, a database row or an error message, on success, on a 401 or on a 429. (Task 3 `sends Basic auth and keeps the token and every email out of every file`; Task 9 `never prints, stores or records the token, the header or the email`)
2. The command talks to anything but the site it was given: no default site, plain http to a host other than localhost, a site with credentials or a path, a redirect followed, a URL taken from a response body. (Task 3 `takes only a bare https site, or http on localhost`; Task 9 `refuses to follow a redirect` and `refuses to run without --site or --replay`)
3. A second run, or a replay, writes the same issue or the same history item twice, or a re-run moves the counter or a rank. (Task 7 `writes an issue and its history once, however often it is given`; Task 8 `writes nothing twice when it runs again` and `replays a run from its folder without asking Jira`)
4. History is lost, invented or misread: an unmapped value silently dropped, a display text stored as if it were an id (which `history()` would resolve as a person, status or type), an imported entry not at its original time, entries of one Jira change split or two changes merged, a person's name in `meta`. (Task 4 `keeps what it cannot map as display text, and says so` and the type item of FLT-3 in `falls back to the first status…`; Task 7 `keeps the original time, one request per Jira change, and no names`; Task 8 `shows the imported history through the history route`)
5. The import writes around the invariants of the write path: a number or rank clash, a status or type of another project, a resolution without a resolved time, a status with a resolution list left without one of its entries, text PostgreSQL cannot store, the counter left below an imported number, a new issue created while the import runs, a project locked for good by one odd issue. (Task 4 `never leaves an issue in a status with resolutions without one of them` and `removes what PostgreSQL cannot store…`; Task 8 `skips an issue the database refuses…`; Task 1 `refuses a new issue while the project is being imported`; Task 7 `moves the counter above the highest number and keeps ranks in key order` and `refuses a project with issues that were not imported`; Task 8 `imports every issue with its key, its times and its people`)
6. A Jira person is attached to the wrong wilco person: a match by email, a match on a name two people share, an app account taken for a person, a placeholder able to sign in. (Task 6 `matches by display name only, and only one person`, `gives every other account a disabled placeholder, once` and `never uses the email Jira sends`)

## Security

The command handles an administrator's Jira credentials and a whole project's data, and it writes history that can never be corrected, so these rules bind every task. Each points to the decision that details it and the test that pins it.

- **The token comes from the environment only.** `JIRA_API_TOKEN` and `JIRA_EMAIL`, never a flag (`parseArgs` strict refuses `--token`, and no `parseArgs` message is passed through as it is, because the one for a stray positional argument quotes it: decision 23), never a file, never a default. It is used in one place, the `Authorization` header of `get()` in `jira-site.ts`, and never reaches a message, a log line, a raw file, the report, an audit entry or a database row (decisions 2, 4, 22; Task 9 `never prints, stores or records…` on success, 401, 429 and 503). The README tells the operator to read it with `read -rs`, so it stays out of the shell history.
- **The site is explicit and encrypted.** `--site` is required for a fetch and has no default, in no variable and no file. It must be a bare `https://host`; plain `http` only for `localhost`, `127.0.0.1` and `[::1]`, which is where the fake Jira listens. No credentials, path, query or fragment in it (decision 23; Task 3 `takes only a bare https site…`).
- **Requests stay on that site.** Every URL is built from the site and a fixed path; nothing from a response body (`self`, `nextPage`, avatars, card URLs) is ever requested; the only values from a body that reach a URL or a file name are an issue id checked against `^\d{1,18}$` and a page token passed through `URLSearchParams`; redirects are refused, so the `Authorization` header can never follow one to another host; each request times out after 30 seconds; paging stops on a page that does not move on (decision 22; Task 3 `refuses an issue id that is not a number` and `stops when Jira does not move on`; Task 9 `refuses to follow a redirect`).
- **Jira's personal data stays outside the database, the repository and git.** Raw responses go to a run folder with mode `0700`/`0600`, by default under the operator's home (`~/.wilco-import`), never inside the checkout, where agents and the Docker build context (`COPY . .`) would see it; `.gitignore` and `.dockerignore` list `.wilco-import` all the same for an `--out` given inside the tree. `GET /myself` (the token owner's email) is never stored, and every `emailAddress` value is blanked to `null` before a body is written, because the import never reads it; history refers to people by wilco id only, and `meta` and the audit details carry no names; placeholder addresses are derived, never Jira's `emailAddress` (decisions 4, 16, 17, 21; Task 6 `never uses the email Jira sends`; Task 4 `never stores a name… in meta`; Task 9 `never prints, stores or records…`). The report is printed to stdout, so the README tells the operator to run the real import in a plain terminal, not inside an agent session.
- **One write path.** The issue tables are written only by `issues/issue-import.ts`, which keeps the write path's invariants (decision 8; `write-path.spec.ts`); placeholder users only by `people/placeholder-users.ts`; the lock column only by `IssueImport.begin` and `finish`.
- **Roles.** The command connects as the application role through `DATABASE_URL`, runs `assertApplicationRole` before it fetches anything, and refuses to start when `MIGRATION_DATABASE_URL` is set. The application role already has what the import needs and nothing more: INSERT on `issue` and `"user"`, UPDATE on `project` (0007 grants `importing_since` by column as well, so the narrowed grants of the M7 plan keep it), and on `issue_event` only the named insert columns, which include `occurred_at`, `source` and `external_id` (0003) while the trigger still stamps `recorded_at`. It still cannot change or delete a history row (decision 23; Task 9 `refuses the migration role…`).
- **Who did it.** `--as` names a project Admin; the run is one `audit_log` entry `jira_imported` with that person as actor, `via = 'import'`, the project as target, counts only, outcome `success`, `failed` or `denied` (decisions 6, 24; Task 7 `records the run with counts only…`).
- **Development only.** The command runs only when `NODE_ENV` is `development` or `test`: an allow list, so a laptop with `NODE_ENV` unset and `DATABASE_URL` tunnelled to production is refused too (decision 23; Task 9 `refuses to run with NODE_ENV unset`).

## Decisions made in this plan

The spec is silent on each of these, or the code as built forces them. Each is binding for the tasks below until the owner rules otherwise; the As built task records his rulings.

1. **Name and wiring of the command.** `pnpm --filter @wilco/api import:jira -- <flags>` (pnpm 12.4.1 drops the `--` before running the script: checked with `pnpm run` in a scratch package, which received `["--site","x","--project","FLT"]`; `runImport` also drops one leading `--` in case the filter form passes it, pinned in Task 8), the script `"import:jira": "nest build && node dist/import/import-cli.js"`, the same shape as `migrate`. `import-cli.ts` is three lines around `runImport(argv, env, io)` in `import/run-import.ts`, which tests call in process; one test spawns the built file (Task 9). The command does not boot Nest: `loadConfig` demands the sign-in settings (section 9), which an import has no use for, so the CLI builds its few services by hand on one Kysely instance from `createDb(DATABASE_URL)`.
2. **Flags and environment.** Flags: `--site <https URL>` (required unless `--replay`), `--project <KEY>` (required), `--as <email>` (required), `--size-field <customfield_NNNNN>` (optional, checked against `^customfield_\d{1,10}$`, since it goes into the search's `fields`), `--out <folder>` (default `join(homedir(), '.wilco-import')`, never inside the checkout: pnpm runs the script with `apps/api` as its working directory, so a relative `--out` or `--replay` resolves against `apps/api`, which the README says), `--replay <run folder>`. Environment: `DATABASE_URL` (required), `JIRA_EMAIL` and `JIRA_API_TOKEN` (required unless `--replay`). `parseArgs` runs with `strict: true`, so `--token`, `--api-token` or any unknown flag is refused. `--site` and `--replay` together are refused. There is no default site, no site in an environment variable and no site in a config file: a run that does not name its site on the command line does not start.
3. **Fetch first, then import.** The whole project is fetched into the run folder before anything is written to wilco. A fetch that stops (401, 429, a 5xx, a timeout, a redirect) leaves the folder without `fetched.json`, writes nothing to the database, not even the import lock, and exits 1 with a message naming the request (method and path with query, never the host's credentials or headers), the status, `Retry-After` and `RateLimit-Reason` when present, and how far it got. No retry, no resume (spec section 13: phase 3). A folder without `fetched.json` cannot be replayed: a missing page would drop issues silently.
4. **Raw responses are files, not a table.** History is append-only, so reworking the mapping means a fresh database (`docker compose down -v` or a new development database), and the raw records must survive that; files also keep Jira's personal data (names, avatars, perhaps emails) out of every database backup. The run folder holds `run.json` (`{ runId, site, projectKey, sizeField, startedAt }`), `search-0001.json` … (each search page's response text as Jira sent it, never re-serialised: `JSON.stringify` throws on nesting that `JSON.parse` accepts), `changelog-<issueId>-<startAt>.json` (each changelog page, the same way), `failed.json` when the fetch stopped (`{ request, status, retryAfter, reason, body }`, `body` being Jira's response text cut to 10,000 characters), `fetched.json` when it completed (`{ issues, requests, finishedAt }`), and `report-<UTC stamp>-<8 random hex>.md` after each import, a new one per import so neither a replay of the same folder nor two imports finishing in the same second ever meet an existing file. **Departures (small) from spec section 13's "every raw response is stored":** the body of `GET /myself` is never stored, because it describes the token's owner and carries their email; its status is enough to know the credentials worked. Every `"emailAddress": "<…>"` in a body is replaced with `"emailAddress": null` in the text before it is written (data minimisation: the import never reads it, decision 16); nothing else in the text changes. No request or response header is stored. Files are written with mode `0600` and the flag `wx` (never overwritten), folders with mode `0700`. The default folder is `~/.wilco-import` (decision 2); `.wilco-import/` is added to `.gitignore` and `**/.wilco-import` to `.dockerignore` for an `--out` given inside the tree. Spec section 7's "found through `external_id`": an issue's `external_id` is Jira's issue id, its changelog files carry it in their name, and its search page is the one whose `issues[].id` holds it (`readRun` indexes them). The original ADF of a description is in the search page, beside the Markdown in `issue.description` (spec section 13).
5. **Which wilco project.** The command imports into an existing wilco project whose key equals the Jira project key, made beforehand from a template by a person (the trial uses the software template). It does not create projects: `ProjectService.create` would need a caller with a session and a channel, and the trial's question is history, not project setup. The project must hold no issue that was not imported from this same source (`source is distinct from <this run's source>`: made in wilco, or imported from another site), so imported numbers can never clash with anyone else's; a re-run into a project that holds only this site's imported issues is allowed. An issue whose key does not start with `<KEY>-` (moved in Jira after the search started) is skipped and reported.
6. **Who runs it.** `--as` names, by email, an active internal person who is project Admin of that project by `projectRoleOf` (an organisation Owner or Admin is). The run's `audit_log` entry names that person as actor with `via = 'import'`, no credential and the run id as `request_id`. A person who exists but lacks the role gets a `denied` entry and exit 1; an unknown email gets exit 1 and no entry. `RequestOrigin.via` widens to `'web' | 'mcp' | 'import'` for this (the contracts' `viaSchema` already has `import`).
7. **The import lock.** Migration `0007_project_importing` adds `project.importing_since timestamptz` (null: not being imported) and runs `grant update (importing_since) on project to <app role>`. Today the role has table-level UPDATE from 0001's default privileges, so the grant changes nothing; it is there because the M7 plan (`docs/superpowers/plans/2026-11-21-wilco-m7-configuration.md`, decision 34, also numbered `0007`) revokes table-level UPDATE on `project` and grants a column list, and PostgreSQL's table-level REVOKE removes column grants too. Whichever lands second carries the other: if M7 merges first, this migration becomes `0008` and its grant is what lets `begin` and `finish` write the column; if this merges first, M7's decision 34 list and its 0007 grant line must add `importing_since` (the controller makes that one-word edit to the M7 plan before it is dispatched; Task 0 checks it). Either way Task 1's test asserts the column privilege. `IssueImport.begin` sets `importing_since` (keeping an earlier value) under the project row lock, after checking decision 5; `IssueService.create` reads it under the same lock it already takes and answers 409 `{ code: 'project_importing', message: 'This project is being imported and takes no new issues until the import ends.' }` with nothing written. Edits and moves of existing issues stay allowed (spec: "accepts no new issues"); the importer never updates an issue that exists, so they cannot collide. A run that succeeds clears the lock. An issue the database refuses for its data (SQLSTATE class `22` or `23`: a check, a foreign key, a value PostgreSQL cannot store) is rolled back alone, reported as `skipped_issue` with its key and the SQLSTATE, and the run carries on (decision 26), so one odd issue cannot lock the project for good. Any other failure after `begin` (the connection, a bug) leaves the lock set and says to run again (`--replay` of the same folder finishes it); if a replay cannot, the README gives the one SQL statement that clears it as the migration role. MCP's next-step table gains `project_importing: 'Try again once the import has finished.'`. **ponytail:** no guard against two runs at once on the same project; both are idempotent per issue under the project lock, and this is a development instance.
8. **The import-specific writer.** `IssueService.create` cannot be reused: it numbers from the counter, stamps the caller as reporter and actor, stamps `occurred_at` with `now()`, takes `via` from a `Caller` whose credential is a session or a token, and checks the assignee can read the project. `issues/issue-import.ts` (`IssueImport`) keeps every invariant that is not about who is calling: it takes the project lock `for no key update` per issue, writes the issue and all its history in one transaction, uses only this project's type and status ids (composite foreign keys), keeps `resolution` null unless `resolved_at` is set, never leaves an issue in a status with a resolution list without one of its entries (the mapper sees to it, decision 13, as `transition()` requires), deduplicates labels, ranks after the highest key (`generateKeyBetween`), moves `next_issue_number` to `greatest(next_issue_number, number + 1)`, and writes `created_via = 'import'`. It skips what the caller-bound rules are for: permission per issue (checked once in `begin`, decision 6), the reporter being the caller, and the assignee being a reader of the project (an imported assignee may be a placeholder: history must say who it was).
9. **Idempotency keys.** `source = 'jira:' + site hostname` (no port, no scheme) on the issue and on every event. `external_id`: the Jira issue id for the issue (`'10042'`), `'<issueId>:created'` for the synthesized created row, and `'<historyId>:<itemIndex>'` for each changelog item (the index in that history's `items`, as stored in the raw file). Inserts use `on conflict (source, external_id) where source is not null do nothing`, repeating the partial index's predicate so PostgreSQL infers it. An issue that exists is never updated; its new changelog items (if Jira moved on between runs) are appended and the report counts them as `issue_changed_since_first_import`.
10. **One request per Jira change.** All rows from one Jira history entry share one `request_id` (a `randomUUID()` made by the writer per history id) and its `occurred_at`, because `history()` groups an entry on `(request_id, occurred_at)`. The created row has a request of its own. Re-runs skip existing rows, so their request ids never change.
11. **The created row.** Jira's changelog has no creation (facts §4). The writer adds one `created` row at `fields.created` by the creator (the person who actually created it in Jira; else the reporter, else the unknown account), with no field values, as M3's created rows have none. The issue row holds the current state; no initial state is reconstructed. The issue's `reporter_id` is the reporter (who the issue is attributed to; else the creator, else the unknown account); history being append-only, the created row's actor is the one that must be right, hence the creator first.
12. **What each changelog item becomes.** One `issue_event` row for each item whose field has a home in wilco, in the item's order:

    | Jira `fieldId` | `kind` / `field_key` | values (mapped) | values (not mapped) | display |
    |---|---|---|---|---|
    | `status` | `transitioned` / `status` | wilco status ids | `null` | wilco names when mapped, else Jira's `fromString` / `toString` |
    | `resolution` | `field_changed` / `resolution` | the spelling of the first match in any status's `resolutions` of this project, by position (a changelog item does not say which status it was set for) | `null` | as values when mapped, else Jira's text |
    | `priority` | `field_changed` / `priority` | the level (`'high'`) | `null` | the level when mapped, else Jira's text |
    | `issuetype` | `field_changed` / `type` | wilco type ids | `null` | wilco names when mapped, else Jira's text |
    | `assignee` | `field_changed` / `assignee` | wilco user ids (through the account table) | — | `null` (people are looked up when read) |
    | `summary` | `field_changed` / `title` | the texts | — | the texts |
    | `description` | `field_changed` / `description` | Jira's texts, which are wiki-style text and not Markdown (facts §4) | — | `null`; `meta = {"format":"jira_text"}` |
    | `labels` | `field_changed` / `labels` | the space-separated lists as arrays (a `null` or empty side is `[]`, as M3 writes) | — | joined with `', '` (`''` for `[]`) |
    | `--size-field` | `field_changed` / `size` | `XS` … `XL` | `null` | as values when mapped, else Jira's text |

    Values are JSON (`JSON.stringify`), SQL `null` where there is none, as M3 decision 10 says. An unmapped value is never stored as a value: `history()` reads any string in `status`, `type` or `assignee` as an id. **Departure from spec section 13** ("each changelog item becomes an `issue_event` row"): items of fields with no home in wilco (`Sprint`, `Rank`, `reporter`, `Link`, `Attachment`, `Flagged`, `parent`, `IssueParentAssociation`, `timeestimate`, any other custom field) are not written, because the activity list and the filters read `field_key` as a wilco field and would show rows they cannot word. They are counted per field name in the report's "no home in `issue_event`" section, which is the trial's main finding; phase 3 decides with the numbers in hand.
13. **Mapping the current state.** By name, trimmed and case-insensitive, to this project's configuration: status to a status (else the first status by position of the category Jira's `statusCategory.key` names: `new` → to do, `indeterminate` → in progress, `done` → done); type to a type (else the first `standard` type by position); resolution to an entry of the mapped status's `resolutions` (else `null`). **The resolution invariant:** `transition()` never leaves an issue in a status that has a resolution list without one of its entries, so when the mapped status has a non-empty `resolutions` and Jira's resolution matches none of them (or is `null`), the issue goes to the first `done` status by position whose `resolutions` is empty, with resolution `null`, and the mapper records `unmapped resolution` (Jira's text, or `(none)`) and `unmapped status` (Jira's status name); a project with no such status skips the issue (`skipped_issue`). Priority `Highest`/`High`/`Medium`/`Low`/`Lowest` to its level (else `medium`); size from `--size-field` when it is an option whose `value` is `XS`, `S`, `M`, `L` or `XL` (else `null`). Every fallback is an `unmapped` finding with Jira's text. `resolved_at` is `resolutiondate` (else `updated`) when the mapped status is in the done category, else `null`. **Text that PostgreSQL cannot store:** every string the mapper takes from Jira (title, labels, description, display texts, item values, account names in `accountsOf`) loses its NUL characters and has lone surrogates replaced with U+FFFD (`text.replaceAll('\u0000', '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '\ufffd')`; not `toWellFormed()`, which the API's `ES2023` target does not type), and a change records `cut` for its field, because one `\u0000` makes `text` and `jsonb` refuse the row. Title: trimmed and cut to 255 code points (`[...text].slice(0, 255).join('')`, never `slice` on UTF-16 units, which can split a pair); labels: the first 20 of at most 50 code points each; both report `cut`. A description over 50,000 characters is kept whole and reported (`long_description`): the limit is the contract's, not the table's.
14. **Story points are not converted.** Spec section 5 says there are no story points. A number in the size field (facts §3: `3`, `0.5`) is unmapped, and the report lists each distinct number with its count, so the owner can decide a conversion with real numbers. No table of points to sizes is invented here.
15. **Parents are not imported.** `parent` would need a second pass over issues already written, and its changelog items have no home (decision 12). Each issue with a parent is counted (`parent_skipped`).
16. **People.** Every Jira account in an issue (reporter, creator, assignee), a history author, or an `assignee` item's `from`/`to` is matched once per run, keyed by `accountId`, to an internal wilco person whose name equals the account's display name (trimmed, case-insensitive), placeholders left out. Exactly one match: that person. None, or more than one (`ambiguous_person`), or an app account (`accountType: 'app'`, `app_account`): a placeholder. A history entry without an author, and an issue with neither reporter nor creator, map to the account `UNKNOWN_ACCOUNT = 'wilco:missing-author'` with the name `Unknown Jira user` (`missing_author` per history entry); `accountsOf` adds that account whenever any of these needs it. The id is one Jira never sends: Jira's own `accountId` `unknown` (a corrupted record, facts §6) stays an account of its own with its own display name. An account's name comes from two passes: first the user objects (the issue's reporter, creator and assignee, then each history's author, oldest first), the first seen winning; then, for an account none of them names, its first `assignee` item's `fromString`/`toString` (the name at the time). Customer accounts (`accountType: 'customer'`) are matched like people. The email Jira may send is never read.
17. **Placeholders.** `people/placeholder-users.ts` (the people module owns user rows; Better Auth's adapter and `MembershipService` are the other writers) inserts `"user"` rows with the Jira display name, `kind = 'internal'`, `disabled_at = now()` and the email `jira-<first 24 hex of sha256(source + '\0' + accountId)>@placeholder.invalid`, `on conflict (email) do nothing`, so a re-run finds the same row and no account id is stored. `.invalid` is reserved (RFC 2606) and in no allowed domain, and the row is disabled, so nobody can sign in as it. No role binding is given, so placeholders do not appear on the people screen (its query joins the organisation binding) and cannot be assigned through the API; they appear only as actors and imported assignees in history and on issues. Creating them writes no audit entry of their own: the run's entry counts them (`placeholders`).
18. **Jira times.** `2026-03-02T09:14:05.123+0000` becomes `2026-03-02T09:14:05.123Z` through `new Date(normalised).toISOString()` after inserting the colon in the offset (facts §7). A time that does not parse skips the issue (`skipped_issue`). Imported `occurred_at` keeps milliseconds; history cursors carry microseconds, so nothing is lost.
19. **What "looked wrong in `issue_event`" means.** Computed checks, each a finding kind with a count: `display_only` per field (a row written with display text only); `description_text` (description history holds Jira text, not Markdown); `ignored_field` per Jira field (no home, decision 12); `replay_mismatch` per field (the last changelog `toString` of status, resolution, priority, issue type, summary or assignee differs from the current value Jira sends: the changelog does not tell the whole story); `before_created` (a change older than the issue); `same_instant` (two Jira changes of one issue at the same millisecond, which the history route would still keep apart by request); `app_account` (once per account, from people matching) and `missing_author` (once per history entry) (the actor is not a person); `issue_changed_since_first_import` (decision 9). Plus `unknown_adf_node` per node type for the converter.
20. **ADF to Markdown.** `adfToMarkdown(adf)` covers the node and mark table of facts §5 and answers `{ markdown, unknownNodes }`. Text outside code escapes `\`, `` ` ``, `*`, `_`, `~`, `[`, `]`, `<`, `>`, and at the start of a line a `#`, `-`, `+` or the `.` after leading digits; a table cell also escapes `|`. Marks nest em, strong, strike, then link outermost; adjacent text nodes with equal marks are merged first, and leading and trailing whitespace of a marked run goes outside its delimiters (`**often stale** `, never `**often stale **`, which CommonMark shows as asterisks); a run of whitespace only gets no delimiters. `code` takes the text as it is and drops the other marks; its fence is one backtick longer than the longest run of backticks inside (padded with a space when the text starts or ends with one), and a code block's fence is at least three backticks and longer than any run inside. Underline, text and background colours, border, sub/superscript, and the block marks (alignment, indentation, breakout) are dropped with their text kept. A mention renders as its `text` (adding `@` when it lacks one; `@unknown` when it has none): mention links to wilco users are phase 2. `media` of type `link` renders like a file (`[attachment: <alt or id>]`); `syncBlock` and `bodiedSyncBlock` keep their content. A table's first row is the header whatever its cell types; a cell renders inline: its blocks are rendered (a hard break as a space there), every run of line breaks inside it (between paragraphs, between list items) becomes one space, and `|` is escaped, so a cell can never end the table; `colspan` is padded with empty cells; **ponytail:** `rowspan` is not padded, add when a real description has one. An unknown node renders the text of its descendants and adds its type to `unknownNodes`. Nesting deeper than 100 levels renders nothing below that level and adds `too_deep` to `unknownNodes` once, so a hostile document cannot exhaust the stack. A `date` whose timestamp is not a digits-only string of milliseconds inside `Date`'s range renders its raw text. It never throws. `null` gives `''`.
21. **The report.** `renderReport` writes Markdown with fixed headings: the run line, the counts, "Fields" (mapped and unmapped per field kind), "Values that could not be mapped", "No home in issue_event", "People", "What looked wrong in issue_event", "Rich text", "Issues skipped". The command prints it to stdout and writes `report-<UTC stamp>-<8 hex>.md` in the run folder (decision 4). Every cell has control characters (newlines included) replaced with a space and `|` escaped, because Jira users write those strings and the report reaches a terminal. It may name Jira display names (placeholders, ambiguous names): the folder is the operator's, outside the repository by default, never committed. It never holds an email, an account id or the site's token. `docs/release/import-trial-findings.md` (Task 11) is a numbers-only template.
22. **Requests.** Every URL is `new URL(path, site)` and must keep the site's origin; nothing from a response body (`self`, `nextPage`, avatar URLs) is ever requested. `fetch` runs with `redirect: 'error'` and `AbortSignal.timeout(30_000)`. Search: `GET /rest/api/3/search/jql` with `jql = project = <KEY> ORDER BY key ASC` (the key is checked against `^[A-Z][A-Z0-9]{1,9}$` first, so no JQL can be injected), `fields` = `summary,description,status,resolution,resolutiondate,priority,issuetype,labels,reporter,creator,assignee,created,updated,parent` plus the size field, `maxResults=50`, and `nextPageToken` from the previous page until `isLast` is true or the token is absent or null (facts §2). Changelog: `GET /rest/api/3/issue/<id>/changelog?startAt=N&maxResults=100` until `isLast` is true (facts §4, oldest first), the next `startAt` being this one plus the page's `values.length`. Every query string is built with `URLSearchParams`, never by concatenation. `GET /rest/api/3/myself` comes first and must answer an `accountId` (facts §1: search answers anonymous requests with 200). **What a body may put into a request or a file name:** the schemas (Task 3) accept an issue `id` only as `^\d{1,18}$`, a `key` only as `^[A-Z][A-Z0-9]{1,9}-[1-9]\d{0,8}$` (so its number fits `integer`), a history `id` only as `^\d{1,18}$`; a body that breaks one is refused, so `../` can never reach `join(dir, …)` or a URL path. **Paging always ends:** a search page that repeats an earlier `nextPageToken`, a changelog page with no `values` that is not the last, more than 2,000 search pages or more than 1,000 changelog pages of one issue stop the fetch with `Jira answered GET <path> without moving on <progress>. Nothing was written to wilco.` A body over 50,000,000 characters stops it with `Jira answered GET <path> with a body over 50 MB.`
23. **Refusals.** The command refuses, with exit 1 and one line on stderr: `NODE_ENV` other than `development` or `test`, unset included (a trial runs on a development instance; an allow list, because a deny list lets an unset `NODE_ENV` through to a tunnelled production database), `MIGRATION_DATABASE_URL` set, a `DATABASE_URL` whose role fails `assertApplicationRole`, a missing `DATABASE_URL`, `JIRA_EMAIL` or `JIRA_API_TOKEN` (naming the variable, never a value), a site that is not a bare `https://host` (or `http://localhost`, `http://127.0.0.1`, `http://[::1]` for the fake), and decisions 2, 5 and 6. Messages never contain what the variables hold. `parseArgs` errors are mapped by `code`, never passed through, because `ERR_PARSE_ARGS_UNEXPECTED_POSITIONAL` quotes the stray value (checked on Node 24: `Unexpected argument 'secret-tok'…`) and `ERR_PARSE_ARGS_INVALID_OPTION_VALUE` can span three lines: an unknown option → `Unknown option '<name>'.` with the name only when it matches `^--?[a-z][a-z-]{0,30}$`, else `An unknown option was given.`; a positional argument → `This command takes no positional arguments; give every value with its option.`; a missing or ambiguous value → `An option is missing its value.`; anything else → `The options could not be read.` Any error before `begin` that is not an `ImportRefused` (an unreachable database is an `AggregateError` with an empty message, as `migrate-cli.ts` notes; `EACCES` on `--out`) → `The import could not start (<error name>[, <error code when it is a string>]). Nothing was written to wilco.`, never the error's message, which may quote a connection string.
24. **Audit.** `jira_imported` with target the project and details `{ runId, replay, issues, events, placeholders, unmapped }` (numbers and a boolean only: written rows, placeholders created by this run, unmapped findings), outcome `success`, `failed` (a write failed after `begin`, written on the plain connection after the rollback) or `denied` (decision 6). One entry per run that reached the database.
25. **No new Nest module, no route, no web change.** The import has no screen; history it writes shows on the issue page as M3 built it, with the channel worded `imported`.
26. **An issue the database refuses is skipped, not fatal.** Each issue is written in its own transaction (decision 8). When `write` throws a PostgreSQL error whose SQLSTATE starts with `22` (data exception) or `23` (integrity constraint), `runImport` records `{ kind: 'skipped_issue', value: '<key> (database refused: <sqlstate>)' }`, counts it as skipped and goes on; the issue and its history are written by a later run once the cause is fixed. Any other error stops the run as decision 7 says. The case the fixture can produce is a Jira time in the future, which `issue_event`'s `occurred_at <= recorded_at` check refuses (Task 8 `skips an issue the database refuses…`).

## File Structure

```
.gitignore                                    (changed) .wilco-import/
.dockerignore                                 (changed) **/.wilco-import
apps/api/
  package.json                                (changed) script import:jira
  src/db/migrations/0007_project_importing.ts project.importing_since
  src/db/migrations/index.ts                  (changed)
  src/db/db.types.ts                          (regenerated)
  src/access/caller.ts                        (changed) Via gains 'import'
  src/audit/audit-log.service.ts              (changed) jira_imported
  src/issues/issue.service.ts                 (changed) create refuses while importing
  src/issues/issue-import.ts                  IssueImport: begin, shape, write, finish
  src/mcp/tool-result.ts                      (changed) project_importing next step
  src/people/placeholder-users.ts             matchPeople, placeholder rows
  src/import/adf-markdown.ts (+ .spec.ts)     adfToMarkdown
  src/import/jira-types.ts                    zod schemas of what Jira sends
  src/import/jira-mapper.ts (+ .spec.ts)      jiraTime, accountsOf, mapIssue
  src/import/findings.ts (+ .spec.ts)         Finding, renderReport
  src/import/jira-site.ts (+ .spec.ts)        ImportRefused, siteOf, credentialsFrom, fetchProject, readRun
  src/import/run-import.ts                    runImport(argv, env, io)
  src/import/import-cli.ts                    the entry point
  test/fixtures/jira/fleet.json               the invented Fleet project as Jira would send it
  test/support/fake-jira.ts                   startFakeJira, loopbackOnly, FAKE_EMAIL, FAKE_TOKEN, FLEET
  test/support/build.ts                       assertBuildIsCurrent, moved from main.e2e-spec.ts (Task 9)
  test/issues-importing.e2e-spec.ts           Task 1
  test/placeholder-users.e2e-spec.ts          Task 6
  test/issue-import.e2e-spec.ts               Task 7
  test/import-jira.e2e-spec.ts                Task 8
  test/import-security.e2e-spec.ts            Task 9
README.md                                     (changed) "Trial import from Jira"
docs/superpowers/specs/2026-11-19-wilco-design.md   (changed) sections 13, 17, 19
docs/release/import-trial-findings.md         the findings template (controller, Task 11)
```

---

## Tasks

The pure parts come first (converter, fixtures and fake server, mapper, report), then the database parts (people, writer), then the command that joins them, its security tests and the documents. Test listings leave out their import lines: every name they use is in the task's Interfaces block, comes from an earlier task, or comes from `vitest`, `kysely` (`sql`), `node:*` or the test support of milestones 3 to 6 (`startFleet`, `Fleet`, `createIssue`, `client`, `signInAs`, `Person`, `rows`, `one`, `eventRows`, `auditRows`, `TEST_APP_URL`, `TEST_MIGRATION_URL`, `tokenFor`, `mcpClient`, `callTool`). Also used without an import line: supertest's default export as `request`, `historyPageSchema` from `@wilco/contracts`, `createDb` from `src/db/create-db.js`, `Kysely` from `kysely`, `DB` from `src/db/db.types.js`, `AuditLogService` from `src/audit/audit-log.service.js`, `jiraIssueSchema` and `jiraHistorySchema` from `src/import/jira-types.js`, `fileURLToPath` and `spawnSync` from `node:url` and `node:child_process`, `homedir` from `node:os`.

### Task 0: Reconcile with the code as built

This task changes no code and no plan text: it writes a short report the controller uses to correct the Consumes lines before dispatching Task 1.

**Files:**
- Read only: `apps/api/src/issues/issue.service.ts`, `apps/api/src/issues/write-path.spec.ts`, `apps/api/src/access/{caller,ability,still-active,visible-projects}.ts`, `apps/api/src/audit/audit-log.service.ts`, `apps/api/src/db/{migrate,create-db,role-guard,organisation}.ts`, `apps/api/src/db/migrations/**`, `apps/api/src/migrate-cli.ts`, `apps/api/src/mcp/tool-result.ts`, `apps/api/src/config/config.ts` and `config.spec.ts`, `apps/api/package.json`, `apps/api/tsconfig*.json`, `apps/api/vitest.config*.ts`, `apps/api/test/support/**`, `apps/api/test/main.e2e-spec.ts`, `.gitignore`, `.dockerignore`, `Dockerfile`, `README.md`, and the M7 plan `docs/superpowers/plans/2026-11-21-wilco-m7-configuration.md` (in the main checkout if it is not in this tree) with `git log main --oneline -- apps/api/src/db/migrations` to see whether it has merged.
- Create: nothing in the repository.

- [ ] **Step 1: Compare and report**

One line per name: what this plan assumes, what the code has, "same" or the difference.

| Name | Assumed |
|---|---|
| migrations | `0001` to `0006`; the next free number is `0007`; the M7 plan claims `0007_project_configuration` too (decision 7) |
| M7 merged? | not yet. If it has: renumber this migration to `0008`; `shape()` reads only `retired_at is null` types and statuses; `begin` refuses an archived project (`archived_at is not null`: `<KEY> is archived in wilco.`) and `write` checks `archived_at` under its lock; the project lock in `write` stays `for no key update`. If it has not: the controller adds `importing_since` to M7's decision 34 list and its `grant update (…) on project` line before M7 is dispatched |
| `project` UPDATE grant | table-level, from 0001's default privileges; no column grant yet |
| `Via` (`access/caller.ts`) | `'web' \| 'mcp'`; every place that switches on it (grep `via ===`, `Via` in `src/`) |
| `IssueService.create` | locks the project row with `selectFrom('project').select('id').where('id', '=', project.id).forNoKeyUpdate()` before `stillActive` |
| `actorColumns`, `json`, `generateKeyBetween` use | module-private in `issue.service.ts` |
| `projectRoleOf(bindings, project)`, `liveBindings(trx, userId, projects?)`, `toBinding` | exported from `access/ability.ts` and `access/still-active.ts` |
| `AuditDetails`, `AUDIT_DETAIL_KEYS`, `AuditEntry.actor.credential` nullable, `target.type` includes `'project'` | `audit/audit-log.service.ts` |
| `assertApplicationRole(db)` | `db/role-guard.ts`, throws `RoleGuardError` |
| `organisationId(db)` | `db/organisation.ts` |
| `NEXT` table | `mcp/tool-result.ts`, keyed by error code |
| `tsconfig.json` of the API | `rootDir: "."`, so `src/**/*.spec.ts` may import `../../test/support/*.js` |
| unit test config | `vitest.config.ts` includes `**/*.spec.ts`, so `src/import/*.spec.ts` run under `pnpm --filter @wilco/api test` |
| test support | `startFleet`, `createIssue`, `signInAs`, `client`, `rows`, `one`, `eventRows`, `auditRows`, `tokenFor(app, person, { scope })`, `mcpClient(app, secret, era, name)`, `callTool(mcp, name, args)` answering `{ isError, text, structured }` |
| `config.spec.ts` "knows every example secret" | scans `README.md` for `_SECRET`/`_PASSWORD` assignments; `JIRA_API_TOKEN` matches neither, and Task 10 writes no value for it anyway |
| `.gitignore`, `.dockerignore` | no `.wilco-import` yet; the `Dockerfile` build stage runs `COPY . .` |
| README | no section on migrations; the import section goes after "Develop" (its last subsection is "End-to-end test") and before "Settings" |
| `issue_event` checks | `occurred_at <= recorded_at` (0003), which a future Jira time breaks (decision 26) |

Browser check: no UI.

- [ ] **Step 2: Checkpoint**

No files. The controller fixes the Consumes lines from the report and renumbers the migration if `0007` is taken.

---

### Task 1: Migration `0007_project_importing`, and no new issues while importing

**Files:**
- Create: `apps/api/src/db/migrations/0007_project_importing.ts`, `apps/api/test/issues-importing.e2e-spec.ts`
- Modify: `apps/api/src/db/migrations/index.ts`, `apps/api/src/db/db.types.ts` (regenerated), `apps/api/src/issues/issue.service.ts`, `apps/api/src/mcp/tool-result.ts`

**Interfaces:**
- Consumes: the migration pattern of `0006_project_access.ts`; `IssueService.create`'s project lock; `NEXT` in `tool-result.ts`.
- Produces, exactly:

```ts
// apps/api/src/db/migrations/0007_project_importing.ts
import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// The trial import (milestone 4). While `importing_since` is set the project takes no new issues (IssueService.create), so imported numbers never meet wilco's own. The column grant is named although 0001's default privileges cover it today: a later narrowing of `project`'s update grants to a column list (the M7 plan) must keep this column, and this grant is what it keeps.
export function projectImporting(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      await sql`alter table project add column importing_since timestamptz`.execute(db);
      await sql`grant update (importing_since) on project to ${app}`.execute(db);
    },
  };
}
```

- Produces in `IssueService.create`: the lock query selects `importing_since` too; when it is not null, after `stillActive`, throw `apiError(409, 'project_importing', 'This project is being imported and takes no new issues until the import ends.')` (one more entry in `refuse`). The audit refusal path does not change: this is not a permission refusal and writes no audit entry.
- Produces in `tool-result.ts`: `project_importing: () => 'Try again once the import has finished.'` in `NEXT`.

- [ ] **Step 1: Write the failing test**

```ts
// apps/api/test/issues-importing.e2e-spec.ts
const importing = (on: boolean) =>
  rows(sql`update project set importing_since = ${on ? sql`now()` : null} where key = 'FLT'`, TEST_APP_URL);

describe('a project being imported', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
    await createIssue(f, { title: 'Berth list' }); // FLT-1, made before the import started
  });
  afterAll(() => f.app.close());

  it('lets the application role set the lock by a column grant of its own', async () => {
    expect(await rows(sql<{ ok: boolean }>`
      select has_column_privilege(current_user, 'project', 'importing_since', 'UPDATE') as ok,
             -- information_schema shows table-level grants per column too; only the column's own ACL proves the named grant.
             (select array_to_string(attacl, ',') like '%' || current_user || '=w/%' from pg_attribute
              where attrelid = 'project'::regclass and attname = 'importing_since') as named`, TEST_APP_URL)).toEqual([{ ok: true, named: true }]);
  });

  it('refuses a new issue while the project is being imported, and writes nothing', async () => {
    await importing(true);
    const before = await eventRows();
    const answer = await client(f.app, f.anna).post('/projects/FLT/issues', { title: 'Harbour sync' }).expect(409);
    expect(answer.body).toEqual({
      statusCode: 409,
      code: 'project_importing',
      message: 'This project is being imported and takes no new issues until the import ends.',
    });
    expect(await eventRows()).toEqual(before);
    expect(await one(sql<{ n: number }>`select next_issue_number as n from project where key = 'FLT'`)).toEqual({ n: 2 });
    expect(await auditRows('issue_created')).toEqual([]);
  });

  it('still lets an existing issue be edited and moved', async () => {
    const issue = await client(f.app, f.anna).get('/issues/FLT-1').expect(200);
    await client(f.app, f.anna).patch('/issues/FLT-1', { version: issue.body.version, title: 'Berth list for Harbour' }).expect(200);
    await client(f.app, f.anna)
      .post('/issues/FLT-1/transition', { version: issue.body.version + 1, toStatusId: f.status('In progress').id })
      .expect(200);
  });

  it('tells an assistant to try again later', async () => {
    const token = await tokenFor(f.app, f.anna, { scope: 'issues:write' });
    const mcp = await mcpClient(f.app, token.secret, 'modern', 'Claude Code');
    try {
      const result = await callTool(mcp, 'create_issue', { project: 'FLT', title: 'Harbour sync' });
      expect(result.isError).toBe(true);
      expect(result.text).toContain('Try again once the import has finished.');
    } finally {
      await mcp.close();
    }
  });

  it('takes new issues again once the import has ended, after the numbers it holds', async () => {
    await importing(false);
    expect((await createIssue(f, { title: 'Harbour sync' })).key).toBe('FLT-2');
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test:e2e issues-importing`
Expected: FAIL: the first two tests stop on `column "importing_since" of relation "project" does not exist`.

- [ ] **Step 3: Implement**

Write the migration and add `'0007_project_importing': projectImporting` to `index.ts`. Change `IssueService.create` and `NEXT` as the Interfaces say. Regenerate the types against `wilco_test` after migrating it, as `scripts/ci.sh` does: drop and recreate `public`, build the API, run `node apps/api/dist/migrate-cli.js` with `MIGRATION_DATABASE_URL` set to the test migration URL, then `DATABASE_URL=<test migration url> pnpm --filter @wilco/api db:types`. `Project` gains `importing_since: Timestamp | null`.

Edge cases this task pins: the named column grant (decision 7), which the M7 plan's narrowing must keep; the refusal happens under the project lock, so a create that waited for an import's `begin` (Task 7) sees the flag; nothing is written and the counter does not move; edits and moves are not blocked (decision 7); the MCP answer says what to do.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api build && pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass, `migrate.e2e-spec.ts` and `write-path.spec.ts` included.

Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/db/**`, `apps/api/src/issues/issue.service.ts`, `apps/api/src/mcp/tool-result.ts`, `apps/api/test/issues-importing.e2e-spec.ts`. Suggested message: `feat(api): a project being imported takes no new issues`.

---

### Task 2: ADF to Markdown

**Files:**
- Create: `apps/api/src/import/adf-markdown.ts`, `apps/api/src/import/adf-markdown.spec.ts`

**Interfaces:**
- Consumes: nothing.
- Produces, exactly as signature:

```ts
// GitHub-flavoured Markdown for an Atlassian Document Format value (facts §5, decision 20). Pure: never throws, never reads anything but its argument.
export function adfToMarkdown(adf: unknown): { markdown: string; unknownNodes: string[] };
```

`unknownNodes` lists each unknown node's `type` once per occurrence, in document order (`'?'` for a node without a string `type`).

- [ ] **Step 1: Write the failing test**

```ts
// apps/api/src/import/adf-markdown.spec.ts
type Node = Record<string, unknown>;
const doc = (...content: Node[]): Node => ({ type: 'doc', version: 1, content });
const p = (...content: Node[]): Node => ({ type: 'paragraph', content });
const t = (text: string, ...marks: (string | Node)[]): Node => ({
  type: 'text',
  text,
  ...(marks.length > 0 ? { marks: marks.map((m) => (typeof m === 'string' ? { type: m } : m)) } : {}),
});
const md = (...content: Node[]) => adfToMarkdown(doc(...content)).markdown;
const item = (...content: Node[]): Node => ({ type: 'listItem', content });
const cell = (type: string, text: string, attrs: Node = {}): Node => ({ type, attrs, content: [p(t(text))] });

describe('adfToMarkdown', () => {
  it.each<[string, Node[], string]>([
    ['a paragraph, blank line between blocks', [p(t('one')), p(t('two'))], 'one\n\ntwo'],
    ['headings 1 to 6', [1, 2, 6].map((level) => ({ type: 'heading', attrs: { level }, content: [t('Why')] })), '# Why\n\n## Why\n\n###### Why'],
    ['strong, em, strike, code', [p(t('a', 'strong'), t(' '), t('b', 'em'), t(' '), t('c', 'strike'), t(' '), t('d()', 'code'))], '**a** _b_ ~~c~~ `d()`'],
    ['a link, outermost', [p(t('notes', 'strong', { type: 'link', attrs: { href: 'https://docs.example.net/harbour' } }))], '[**notes**](https://docs.example.net/harbour)'],
    ['code drops the other marks and escapes nothing', [p(t('a*b', 'code', 'strong'))], '`a*b`'],
    ['marks without Markdown keep their text', [p(t('x', 'underline', { type: 'textColor', attrs: { color: '#ff0000' } }, { type: 'subsup', attrs: { type: 'sub' } }))], 'x'],
    ['Markdown characters in text are escaped', [p(t('a*b_c [d] <e> `f` \\g'))], 'a\\*b\\_c \\[d\\] \\<e\\> \\`f\\` \\\\g'],
    ['a hard break', [p(t('one'), { type: 'hardBreak' }, t('two'))], 'one\\\ntwo'],
    ['a mention, with and without @', [p({ type: 'mention', attrs: { id: '712020:x', text: '@Jan S.' } }, t(' '), { type: 'mention', attrs: { id: '712020:y', text: 'Tom R.' } })], '@Jan S. @Tom R.'],
    ['an emoji, its character or its short name', [p({ type: 'emoji', attrs: { shortName: ':ship:', text: '🚢' } }, { type: 'emoji', attrs: { shortName: ':anchor:' } })], '🚢:anchor:'],
    ['an inline card with and without a url', [p({ type: 'inlineCard', attrs: { url: 'https://jira.example.net/browse/HRB-12' } }, t(' '), { type: 'inlineCard', attrs: { data: {} } })], '<https://jira.example.net/browse/HRB-12> [link]'],
    ['block and embed cards', [{ type: 'blockCard', attrs: { url: 'https://docs.example.net/a' } }, { type: 'embedCard', attrs: { url: 'https://docs.example.net/b' } }], '<https://docs.example.net/a>\n\n<https://docs.example.net/b>'],
    ['a status', [p({ type: 'status', attrs: { text: 'IN REVIEW', color: 'blue' } })], '`IN REVIEW`'],
    ['a date', [p({ type: 'date', attrs: { timestamp: '1772668800000' } })], '2026-03-05'],
    ['a nested bullet list', [{ type: 'bulletList', content: [item(p(t('a'))), item(p(t('b')), { type: 'bulletList', content: [item(p(t('c')))] })] }], '- a\n- b\n  - c'],
    ['an ordered list from its order', [{ type: 'orderedList', attrs: { order: 3 }, content: [item(p(t('a'))), item(p(t('b')))] }], '3. a\n4. b'],
    ['a code block with its language', [{ type: 'codeBlock', attrs: { language: 'typescript' }, content: [t('const a = 1;\nconst b = a * 2;')] }], '```typescript\nconst a = 1;\nconst b = a * 2;\n```'],
    ['a code block without a language', [{ type: 'codeBlock', content: [t('x')] }], '```\nx\n```'],
    ['a blockquote of two paragraphs', [{ type: 'blockquote', content: [p(t('one')), p(t('two'))] }], '> one\n>\n> two'],
    ['a rule', [p(t('a')), { type: 'rule' }, p(t('b'))], 'a\n\n---\n\nb'],
    ['panels with their label', [{ type: 'panel', attrs: { panelType: 'warning' }, content: [p(t('Mind the rate.'))] }, { type: 'panel', attrs: { panelType: 'custom' }, content: [p(t('x'))] }], '> **Warning:** Mind the rate.\n\n> **Note:** x'],
    ['a table, first row as header, pipes escaped, colspan padded', [{ type: 'table', content: [
      { type: 'tableRow', content: [cell('tableHeader', 'Port'), cell('tableHeader', 'Interval')] },
      { type: 'tableRow', content: [cell('tableCell', 'North | South', { colspan: 2 })] },
    ] }], '| Port | Interval |\n| --- | --- |\n| North \\| South |  |'],
    ['a table whose first row has plain cells', [{ type: 'table', content: [{ type: 'tableRow', content: [cell('tableCell', 'a')] }, { type: 'tableRow', content: [cell('tableCell', 'b')] }] }], '| a |\n| --- |\n| b |'],
    ['media: files as attachments, external as images', [
      { type: 'mediaSingle', content: [{ type: 'media', attrs: { type: 'file', id: 'f1', alt: 'berths.png' } }] },
      { type: 'mediaGroup', content: [{ type: 'media', attrs: { type: 'file', id: 'f2' } }, { type: 'media', attrs: { type: 'external', url: 'https://docs.example.net/b.png', alt: 'map' } }] },
      p(t('see '), { type: 'mediaInline', attrs: { type: 'file', id: 'f3' } }),
    ], '[attachment: berths.png]\n\n[attachment: f2] ![map](https://docs.example.net/b.png)\n\nsee [attachment: f3]'],
    ['a task list', [{ type: 'taskList', content: [{ type: 'taskItem', attrs: { state: 'DONE' }, content: [t('agree')] }, { type: 'taskItem', attrs: { state: 'TODO' }, content: [t('alert')] }] }], '- [x] agree\n- [ ] alert'],
    ['a decision list', [{ type: 'decisionList', content: [{ type: 'decisionItem', attrs: { state: 'DECIDED' }, content: [t('poll')] }] }], '- poll'],
    ['an expand and a nested expand', [{ type: 'expand', attrs: { title: 'Raw' }, content: [p(t('a'))] }, { type: 'nestedExpand', attrs: { title: 'More' }, content: [p(t('b'))] }], '**Raw**\n\na\n\n**More**\n\nb'],
    ['extensions and layouts keep their content', [
      { type: 'bodiedExtension', attrs: { extensionKey: 'x' }, content: [p(t('inside'))] },
      { type: 'layoutSection', content: [{ type: 'layoutColumn', content: [p(t('left'))] }, { type: 'layoutColumn', content: [p(t('right'))] }] },
      { type: 'extension', attrs: { extensionKey: 'toc' } },
      p(t('a'), { type: 'inlineExtension', attrs: { extensionKey: 'x', text: 'inline' } }),
    ], 'inside\n\nleft\n\nright\n\na'],
    ['emphasis with outer spaces keeps them outside', [p(t('Berth times are '), t('often stale ', 'strong'), t('today'), t(' ', 'em'), t('end'))], 'Berth times are **often stale** today end'],
    ['adjacent runs with equal marks merged', [p(t('a', 'strong'), t('b', 'strong'), t('c', 'em'))], '**ab**_c_'],
    ['code with backticks inside, and a fence inside a code block', [p(t('a`b', 'code'), t(' '), t('`x', 'code')), { type: 'codeBlock', content: [t('```\nx\n```')] }], '``a`b`` `` `x ``\n\n````\n```\nx\n```\n````'],
    ['line starts that Markdown would read as structure', [p(t('# not a heading')), p(t('- not a list')), p(t('1. not a list')), p(t('~~not struck~~'))], '\\# not a heading\n\n\\- not a list\n\n1\\. not a list\n\n\\~\\~not struck\\~\\~'],
    ['a table cell holding two paragraphs, a list and a hard break, in one line', [{ type: 'table', content: [
      { type: 'tableRow', content: [cell('tableHeader', 'Note')] },
      { type: 'tableRow', content: [{ type: 'tableCell', attrs: {}, content: [p(t('a'), { type: 'hardBreak' }, t('b')), p(t('c')), { type: 'bulletList', content: [item(p(t('d'))), item(p(t('e')))] }] }] },
    ] }], '| Note |\n| --- |\n| a b c - d - e |'],
    ['media of type link, sync blocks, a mention without text', [
      { type: 'mediaSingle', content: [{ type: 'media', attrs: { type: 'link', id: 'l1' } }] },
      { type: 'syncBlock', attrs: { resourceId: 'r' }, content: [p(t('synced'))] },
      { type: 'bodiedSyncBlock', attrs: { resourceId: 'r' }, content: [p(t('bodied'))] },
      p({ type: 'mention', attrs: { id: '712020:z' } }),
    ], '[attachment: l1]\n\nsynced\n\nbodied\n\n@unknown'],
    ['background colour, border and block marks keep their text', [{ ...p(t('x', { type: 'backgroundColor', attrs: { color: '#ffff00' } }, { type: 'border', attrs: { size: 1, color: '#000' } })), marks: [{ type: 'alignment', attrs: { align: 'center' } }] }], 'x'],
  ])('renders %s', (_name, content, expected) => {
    expect(md(...content)).toBe(expected);
  });

  it('renders an unknown node as its text, and names it', () => {
    expect(adfToMarkdown(doc(p(t('before')), { type: 'futureWidget', content: [{ type: 'whatever', content: [t('kept as text')] }] }, p(t('after'))))).toEqual({
      markdown: 'before\n\nkept as text\n\nafter',
      unknownNodes: ['futureWidget'],
    });
  });

  it('never throws on what is not ADF', () => {
    for (const value of [null, undefined, 'text', 42, [], { type: 'doc' }, { type: 'doc', content: 'x' }, { content: [{}] }])
      expect(() => adfToMarkdown(value)).not.toThrow();
    expect(adfToMarkdown(null)).toEqual({ markdown: '', unknownNodes: [] });
  });

  it('never throws on a date that is not one', () => {
    for (const timestamp of ['x', '1e20', '', 'NaN'])
      expect(md(p({ type: 'date', attrs: { timestamp } }))).toBe(timestamp); // the raw text
  });

  it('stops at 100 levels of nesting instead of exhausting the stack', () => {
    let deep: Node = t('bottom');
    for (let i = 0; i < 100_000; i++) deep = { type: 'blockquote', content: [deep] };
    const result = adfToMarkdown(doc(p(t('top')), deep));
    expect(result.unknownNodes).toEqual(['too_deep']);
    expect(result.markdown.startsWith('top')).toBe(true);
    expect(result.markdown).not.toContain('bottom');
  });
});
```

The whole-description test of FLT-7 needs the fixture, so Task 3 adds it to this file.

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test adf-markdown`
Expected: FAIL: cannot find module `./adf-markdown.js`.

- [ ] **Step 3: Implement**

One recursive function for blocks (joined with a blank line) and one for inline content (concatenated), with a `switch` on `type` and the default branch collecting text and pushing the type to `unknownNodes`. Read every attribute defensively (`typeof x === 'string'`), never with a cast that could throw. List items: the first block on the marker's line, the rest indented by the marker's width (`- ` two spaces, `1. ` three). Blockquote and panel: prefix every line with `> `, an empty line with `>`. Date: `new Date(Number(timestamp)).toISOString().slice(0, 10)` only when `timestamp` matches `^\d{1,16}$` and `Number.isFinite(new Date(…).getTime())` (else the raw text: `Number('')` is `0`, and `toISOString` throws on an invalid date). Carry the depth through both recursive functions and stop at 100 (decision 20). Merge adjacent text nodes with equal marks before rendering marks, and move outer whitespace outside the delimiters. A table cell is rendered with the block function, then its line breaks collapsed (decision 20). A block that renders empty (an `extension` without content) is left out of the join, so no extra blank lines appear; an `inlineExtension` without content renders nothing.

Edge cases: every node and mark of facts §5; nesting, and nesting too deep; escaping, line starts and backtick fences; emphasis next to spaces; cells with several blocks; unknown nodes; values that are not ADF; dates that are not dates.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test adf-markdown && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass.

Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/import/adf-markdown.ts`, `apps/api/src/import/adf-markdown.spec.ts`. Suggested message: `feat(api): convert Atlassian Document Format to Markdown`.

---

### Task 3: Fixtures, the fake Jira and the site client

**Files:**
- Create: `apps/api/test/fixtures/jira/fleet.json`, `apps/api/test/support/fake-jira.ts`, `apps/api/src/import/jira-types.ts`, `apps/api/src/import/jira-site.ts`, `apps/api/src/import/jira-site.spec.ts`

**Interfaces:**
- Consumes: facts §1, §2, §4, §8, §9; decisions 2, 3, 4, 22, 23.
- Produces the fixture `test/fixtures/jira/fleet.json`, `{ "issues": [...], "changelogs": { "<issueId>": [Changelog, ...] } }`, changelogs oldest first. Hosts in `self`, avatar and card URLs are `jira.example.net` and `docs.example.net`. Account ids: `ANNA = 712020:0f6a1c9e-3b1d-4c2a-9a51-anna00000001` (Anna K.), `PIOTR = …-piot00000002` (Piotr), `JAN = …-jans00000003` (Jan S., who carries `"emailAddress": "jan@example.org"` everywhere he appears, to prove it is never used), `TOM = …-tomr00000004` (Tom R.), `BOT = 557058:f0000000-0000-4000-8000-automation01` (`Automation for Jira`, `accountType: "app"`). Every issue carries every requested field: `resolution`, `resolutiondate`, `assignee`, `description` and `customfield_10016` as explicit `null` where empty (the fake returns only keys the fixture has, as Jira returns `null` for an empty field); `creator` and `parent` may be absent, and the schema has them optional. Issues, in key order:

| Key (id) | Fields | Changelog (history id: items) |
|---|---|---|
| FLT-1 (10001) | Task "Show the berth list", status To Do (`new`), priority Medium, no labels, reporter Anna, no assignee, created and updated `2026-02-23T08:00:00.000+0000`, `customfield_10016: null`, description: a paragraph "List every berth with its ETA." and a node `{ "type": "futureWidget", "content": [{ "type": "text", "text": "kept as text" }] }` | none: `"10001": []` in `changelogs`, so the fake answers one empty page (a missing key would be a 404) |
| FLT-2 (10002) | Bug "Crash when a berth has no ETA", status In Progress (`indeterminate`), priority High, labels `["backend"]`, reporter Piotr, creator Anna (reporter and creator differ: decision 11), assignee Tom, created `2026-02-24T10:00:00.000+0100`, updated `2026-02-25T09:00:00.000+0000`, `customfield_10016: 2`, description `null` | 10101 by Tom at `2026-02-25T09:00:00.000+0000`: status `10000` To Do → `3` In Progress; assignee null → TOM (Tom R.); priority `3` Medium → `4` Low |
| FLT-3 (10003) | Story "Berth planner for Harbour", status Blocked (`indeterminate`, id `10100`), priority Highest, labels `["harbour", "planning"]`, reporter Anna, assignee Jan, created `2026-02-26T09:00:00.000+0000`, updated `2026-02-27T12:00:00.000+0000`, `customfield_10016: null`, description a paragraph "Plan berths a week ahead.", `parent: { "id": "10005", "key": "FLT-5" }` | 10102 by Jan at `2026-02-27T12:00:00.000+0000`: status `10000` To Do → `10100` Blocked; `Rank` (`customfield_10019`, custom) `""` → `""`, toString "Ranked higher"; `issuetype` (`fieldId` `issuetype`, jira) `10001` Task → `10002` Story (a type item with an unmapped side, Review Focus 4) |
| FLT-5 (10005) | Epic "Harbour sync", status Closed (`done`), resolution "Won't Do", resolutiondate `2026-03-01T15:00:00.000+0000`, priority Critical (id `10200`), no labels, reporter Anna, no assignee, created `2026-02-27T08:00:00.000+0000`, updated `2026-03-01T15:00:00.000+0000`, `customfield_10016: null`, description null | 10103 by BOT at `2026-02-28T07:00:00.000+0000`: priority `3` Medium → `10200` Critical. 10104 with no `author` at `2026-03-01T15:00:00.000+0000`: status `10000` To Do → `6` Closed; resolution null → `10001` Won't Do |
| FLT-7 (10042) | facts §9 exactly, hosts replaced as above (every real Atlassian host becomes `jira.example.net`, so the inline card is `https://jira.example.net/browse/HRB-12`, and the link becomes `https://docs.example.net/harbour-api`), `changelog` left out of the issue | facts §9's six histories, oldest first (10201 … 10206) |

- Produces in `test/support/fake-jira.ts`, exactly:

```ts
import { readFileSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

// Not the email of any wilco person in the tests, so a scan for it finds only a leak.
export const FAKE_EMAIL = 'jira.admin@example.org';
// Made up, and shaped like no real Atlassian token.
export const FAKE_TOKEN = 'fake-jira-token-0000000000000000';
export type JiraFixture = {
  issues: { id: string; key: string; fields: Record<string, unknown> }[];
  changelogs: Record<string, Record<string, unknown>[]>;
};
export const FLEET: JiraFixture = JSON.parse(
  readFileSync(new URL('../fixtures/jira/fleet.json', import.meta.url), 'utf8'),
) as JiraFixture;

export type FakeJira = {
  url: string; // http://127.0.0.1:<port>, no trailing slash
  requests: { method: string; path: string; authorized: boolean }[];
  close(): Promise<void>;
};
export type FakeJiraOptions = {
  fixture?: JiraFixture;
  searchPage?: number; // issues per search page, default 2
  changelogPage?: number; // histories per changelog page, default 4
  fail?: { path: RegExp; status: number; headers?: Record<string, string>; body?: unknown }; // answered instead, once authorised
  redirectMyselfTo?: string; // answers GET /myself with a 302 to this address
  stall?: 'search' | 'changelog'; // search repeats its first page token forever; or every changelog page is empty and never the last
  omitIsLast?: boolean; // the last search page carries neither nextPageToken nor isLast
};

// Every test file that can reach fetchProject calls this in beforeAll (vitest isolates each file, so nothing restores it): a request to anything but the loopback address fails instead of leaving the machine. No vitest import here: Task 10 loads this file with plain node.
export function loopbackOnly(): void {
  const real = globalThis.fetch;
  globalThis.fetch = (input: string | URL | Request, init?: RequestInit) => {
    const host = new URL(input instanceof Request ? input.url : input).hostname;
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(host)) return Promise.reject(new Error(`A test tried to reach ${host}.`));
    return real(input, init);
  };
}

// A tiny Jira Cloud on the loopback address: /myself, /search/jql with page tokens, /issue/{id}/changelog with startAt, Basic auth checked on every request (facts §1, §2, §4). Search returns only `id` unless `fields` names more, as Jira does.
export async function startFakeJira(options: FakeJiraOptions = {}): Promise<FakeJira> {
  const fixture = options.fixture ?? FLEET;
  const searchPage = options.searchPage ?? 2;
  const changelogPage = options.changelogPage ?? 4;
  const expected = `Basic ${Buffer.from(`${FAKE_EMAIL}:${FAKE_TOKEN}`).toString('base64')}`;
  const requests: FakeJira['requests'] = [];
  const send = (res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => {
    res.writeHead(status, { 'content-type': 'application/json', ...headers });
    res.end(JSON.stringify(body));
  };
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://fake.invalid');
    const path = url.pathname + url.search;
    const authorized = req.headers.authorization === expected;
    requests.push({ method: req.method ?? '', path, authorized });
    if (options.redirectMyselfTo !== undefined && url.pathname === '/rest/api/3/myself') {
      res.writeHead(302, { location: options.redirectMyselfTo });
      res.end();
      return;
    }
    if (!authorized) return send(res, 401, { errorMessages: ['You are not authenticated.'], errors: {} });
    if (options.fail?.path.test(path)) return send(res, options.fail.status, options.fail.body ?? {}, options.fail.headers);
    if (req.method !== 'GET') return send(res, 405, { errorMessages: ['Method not allowed'], errors: {} });
    if (url.pathname === '/rest/api/3/myself')
      return send(res, 200, { accountId: '712020:0f6a1c9e-3b1d-4c2a-9a51-anna00000001', displayName: 'Anna K.', emailAddress: FAKE_EMAIL, active: true, accountType: 'atlassian' });
    if (url.pathname === '/rest/api/3/search/jql') {
      const key = /^project = ([A-Z][A-Z0-9]{1,9}) ORDER BY key ASC$/.exec(url.searchParams.get('jql') ?? '')?.[1];
      if (key === undefined) return send(res, 400, { errorMessages: ['Unbounded JQL queries are not allowed here.'], errors: {} });
      const fields = (url.searchParams.get('fields') ?? '').split(',').filter((f) => f !== '');
      const all = fixture.issues.filter((issue) => issue.key.startsWith(`${key}-`));
      const start = Number((url.searchParams.get('nextPageToken') ?? 'page-0').replace('page-', ''));
      const issues = all.slice(start, start + searchPage).map((issue) =>
        fields.length === 0
          ? { id: issue.id }
          : { id: issue.id, key: issue.key, fields: Object.fromEntries(fields.filter((f) => f in issue.fields).map((f) => [f, issue.fields[f]])) },
      );
      const next = options.stall === 'search' ? searchPage : start + searchPage;
      if (next < all.length || options.stall === 'search') return send(res, 200, { issues, nextPageToken: `page-${next}`, isLast: false });
      return send(res, 200, options.omitIsLast ? { issues } : { issues, isLast: true });
    }
    const changelog = /^\/rest\/api\/3\/issue\/(\d+)\/changelog$/.exec(url.pathname);
    if (changelog) {
      const values = fixture.changelogs[changelog[1] ?? ''];
      if (values === undefined) return send(res, 404, { errorMessages: ['Issue does not exist or you do not have permission to see it.'], errors: {} });
      const startAt = Number(url.searchParams.get('startAt') ?? '0');
      if (options.stall === 'changelog') return send(res, 200, { startAt, maxResults: changelogPage, total: values.length, isLast: false, values: [] });
      const page = values.slice(startAt, startAt + changelogPage);
      return send(res, 200, { startAt, maxResults: changelogPage, total: values.length, isLast: startAt + page.length >= values.length, values: page });
    }
    send(res, 404, { errorMessages: ['Not found'], errors: {} });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
```

- Produces in `src/import/jira-types.ts`: classic zod `looseObject` schemas and their types `JiraUser` (`accountId`, optional nullable `displayName`, optional `accountType`), `JiraItem` (`field`, `fieldtype`, `fieldId`, `from`, `fromString`, `to`, `toString`, each `string`, `null` or absent: facts §4 says any of them may be null, so one odd item never makes `readRun` refuse the run; an item with neither `fieldId` nor `field` is an `ignored_field` named `?`), `JiraHistory` (`id` matching `^\d{1,18}$`, optional nullable `author`, `created`, `items`), `JiraIssue` (`id` matching `^\d{1,18}$`, `key` matching `^[A-Z][A-Z0-9]{1,9}-[1-9]\d{0,8}$` (decision 22: the id goes into a URL path and a file name, the key's number into an `integer`), `fields` with `summary`, `description: unknown`, `status { name, statusCategory { key } }`, nullable `resolution { name }`, nullable `resolutiondate`, nullable `priority { name }`, `issuetype { name }`, `labels: string[]` defaulting to `[]`, nullable `reporter`, `creator` and `assignee`, `created`, `updated`, optional `parent`, and any other key kept), `SearchPage` (`issues`, optional nullable `nextPageToken`, optional `isLast`), `ChangelogPage` (`values`, `isLast`, `startAt`). Unknown keys are kept, never refused.
- Produces in `src/import/jira-site.ts`, exactly as signatures:

```ts
// A refusal or a stop the operator must read: one line, never a secret, an email or a header.
export class ImportRefused extends Error {
  override name = 'ImportRefused';
}
export type Credentials = { email: string; token: string };
// Decision 23: https, or http on localhost, 127.0.0.1 or [::1]; no credentials, path, query or fragment; no default.
export function siteOf(text: string | undefined): URL;
// JIRA_EMAIL and JIRA_API_TOKEN, each required; the message names the variable, never its value.
export function credentialsFrom(env: NodeJS.ProcessEnv): Credentials;
export type FetchSummary = { issues: number; requests: number };
// Decision 3 and 22: /myself, every search page, every changelog page, each body written to `dir` (decision 4). Throws ImportRefused on the first answer that is not 2xx, on a redirect, a timeout or a body that is not what Jira sends.
export function fetchProject(input: { site: URL; credentials: Credentials; projectKey: string; sizeField: string | null; dir: string; runId: string }): Promise<FetchSummary>;
export type StoredRun = { runId: string; site: string; projectKey: string; sizeField: string | null; issues: JiraIssue[]; changelogs: Map<string, JiraHistory[]> };
// Reads a run folder back. Refuses one without fetched.json (decision 3).
export function readRun(dir: string): Promise<StoredRun>;
```

The one place that sends a request, so the rules of decision 22 live once:

```ts
// Every request: the site's origin only, Basic auth, no redirect, 30 seconds. The token is in `authorization` only, which no message, file or log ever receives. `text` is what gets written to the run folder (decision 4), `body` what gets parsed.
async function get(site: URL, authorization: string, path: string): Promise<{ status: number; headers: Headers; text: string; body: unknown }> {
  const url = new URL(path, site);
  if (url.origin !== site.origin) throw new Error('A request would leave the site.');
  let response: Response;
  try {
    response = await fetch(url, { headers: { authorization, accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(30_000) });
  } catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : error instanceof Error ? error.name : 'unknown error';
    throw new ImportRefused(`Could not read GET ${path} from Jira (${cause}). The command follows no redirects.`);
  }
  const text = await response.text();
  if (text.length > 50_000_000) throw new ImportRefused(`Jira answered GET ${path} with a body over 50 MB.`);
  let body: unknown = null;
  try {
    body = text === '' ? null : JSON.parse(text);
  } catch {
    body = null;
  }
  return { status: response.status, headers: response.headers, text, body };
}

// Decision 4: the import never reads an email, so none is kept. Only the value changes; the rest of the text stays as Jira sent it.
const withoutEmails = (text: string) => text.replace(/"emailAddress"\s*:\s*"(?:[^"\\]|\\.)*"/g, '"emailAddress":null');
```

**ponytail:** `response.text()` reads the whole body before the 50 MB check; a streamed cap is not worth it for a command its operator runs and watches.

Stop messages, exactly (`<path>` is the path with its query, `<progress>` is `after <n> search pages and <m> of <k> changelogs`):

| Answer | Message |
|---|---|
| 401 | `Jira refused the credentials (401) on GET <path>. Check JIRA_EMAIL and JIRA_API_TOKEN.` |
| 429 | `Jira answered 429 on GET <path> (Retry-After <s or ->, <RateLimit-Reason or ->) <progress>. Nothing was written to wilco; run again later.` |
| other non-2xx | `Jira answered <status> on GET <path> <progress>. Nothing was written to wilco.` |
| `/myself` 200 without a string `accountId` | `Jira answered GET /rest/api/3/myself without an account: the credentials were not applied.` |
| a body the schema refuses (a hostile `id` or `key` included) | `Jira answered GET <path> with a body this command does not understand.` |
| a page that does not move on, or too many pages (decision 22) | `Jira answered GET <path> without moving on <progress>. Nothing was written to wilco.` |
| a body over 50,000,000 characters | `Jira answered GET <path> with a body over 50 MB.` |

- [ ] **Step 1: Write the fixture, the fake server and the failing test**

Write `fleet.json` from the table above and `fake-jira.ts` exactly. Append to `adf-markdown.spec.ts` (Task 2) the whole-description test, which needs the fixture, with `FLEET` imported from `../../test/support/fake-jira.js`:

```ts
describe('adfToMarkdown on the fixture', () => {
  it('renders the description of FLT-7 as a whole', () => {
    const issue = FLEET.issues.find((i) => i.key === 'FLT-7');
    expect(adfToMarkdown(issue?.fields.description)).toEqual({ markdown: FLT_7_MARKDOWN, unknownNodes: [] });
  });
});

const FLT_7_MARKDOWN = [
  '## Why',
  'Berth times in Fleet are **often stale** because the _nightly_ job uses `pollHarbour()`. See the [Harbour API notes](https://docs.example.net/harbour-api) and drop the ~~CSV export~~.\\\nAsked by @Jan S. 🚢 in <https://jira.example.net/browse/HRB-12>, currently `IN REVIEW`, due 2026-03-05.',
  '- Poll every 15 minutes\n- Keep the last good schedule\n  - for at most 2 hours',
  '1. Add the job\n2. Remove the nightly export',
  '```typescript\nconst every = 15 * 60_000;\nsetInterval(syncBerths, every);\n```',
  '> **Warning:** Harbour rate-limits clients above 10 requests a minute.',
  '> Stale berths cost us a slot last week. (Piotr)',
  '| **Port** | **Interval** |\n| --- | --- |\n| North quay | 15 min |',
  '---',
  '[attachment: berth-schedule.png]',
  '[attachment: 6e1d0c3a-0000-4000-8000-0000000000bb]',
  '- [x] Agree interval with Harbour\n- [ ] Alert when sync fails twice',
  '**Raw sample**',
  'berth=N3 eta=09:40',
].join('\n\n');
```

Then:

```ts
// apps/api/src/import/jira-site.spec.ts
const CREDENTIALS = { email: FAKE_EMAIL, token: FAKE_TOKEN };

describe('siteOf', () => {
  it('takes only a bare https site, or http on localhost', () => {
    expect(siteOf('https://jira.example.net').origin).toBe('https://jira.example.net');
    expect(siteOf('https://jira.example.net/').origin).toBe('https://jira.example.net');
    for (const local of ['http://localhost:8080', 'http://127.0.0.1:9', 'http://[::1]:9']) expect(siteOf(local).protocol).toBe('http:');
    const refusals: [string | undefined, RegExp][] = [
      [undefined, /--site is required/],
      ['', /--site is required/],
      ['jira.example.net', /bare address/],
      ['http://jira.example.net', /must use https/],
      ['http://localhost.example.net', /must use https/],
      ['ftp://jira.example.net', /must use https/],
      ['https://anna:secret@jira.example.net', /bare address/],
      ['https://jira.example.net/jira', /bare address/],
      ['https://jira.example.net/?x=1', /bare address/],
      ['https://jira.example.net/#x', /bare address/],
    ];
    for (const [text, message] of refusals) expect(() => siteOf(text), String(text)).toThrow(message);
  });
  it('never repeats what it was given', () => {
    expect(() => siteOf('https://anna:hunter2@jira.example.net')).toThrow(expect.objectContaining({ message: expect.not.stringContaining('hunter2') }));
  });
});

describe('credentialsFrom', () => {
  it('reads both variables and names the one that is missing, never a value', () => {
    expect(credentialsFrom({ JIRA_EMAIL: FAKE_EMAIL, JIRA_API_TOKEN: FAKE_TOKEN })).toEqual(CREDENTIALS);
    expect(() => credentialsFrom({ JIRA_API_TOKEN: FAKE_TOKEN })).toThrow('JIRA_EMAIL is required');
    expect(() => credentialsFrom({ JIRA_EMAIL: FAKE_EMAIL, JIRA_API_TOKEN: '' })).toThrow('JIRA_API_TOKEN is required');
  });
});

describe('fetchProject against the fake Jira', () => {
  let jira: FakeJira;
  let root: string;
  beforeAll(async () => {
    loopbackOnly();
    root = await mkdtemp(join(tmpdir(), 'wilco-site-'));
  });
  afterAll(() => rm(root, { recursive: true, force: true }));
  afterEach(() => jira.close());
  const fetchInto = async (name: string, options: FakeJiraOptions = {}, credentials = CREDENTIALS) => {
    jira = await startFakeJira(options);
    const dir = join(root, name);
    const result = await fetchProject({ site: siteOf(jira.url), credentials, projectKey: 'FLT', sizeField: 'customfield_10016', dir, runId: '019aa0c0-0000-7000-8000-000000000001' }).then(
      (summary) => ({ summary, error: null }),
      (error: unknown) => ({ summary: null, error }),
    );
    return { dir, ...result };
  };

  it('pages through search and every changelog, and stores each body as it came', async () => {
    const { dir, summary, error } = await fetchInto('complete');
    expect(error).toBeNull();
    expect(summary).toEqual({ issues: 5, requests: 10 }); // myself, 3 search pages, FLT-1/2/3/5 one changelog page each, FLT-7 two
    expect((await readdir(dir)).sort()).toEqual([
      'changelog-10001-0.json', 'changelog-10002-0.json', 'changelog-10003-0.json', 'changelog-10005-0.json',
      'changelog-10042-0.json', 'changelog-10042-4.json', 'fetched.json', 'run.json',
      'search-0001.json', 'search-0002.json', 'search-0003.json',
    ]);
    expect(jira.requests.map((r) => r.path)).toEqual([
      '/rest/api/3/myself',
      expect.stringMatching(/^\/rest\/api\/3\/search\/jql\?jql=project\+%3D\+FLT\+ORDER\+BY\+key\+ASC&fields=summary%2Cdescription%2C.*%2Ccustomfield_10016&maxResults=50$/),
      expect.stringMatching(/&nextPageToken=page-2$/),
      expect.stringMatching(/&nextPageToken=page-4$/),
      '/rest/api/3/issue/10001/changelog?startAt=0&maxResults=100',
      '/rest/api/3/issue/10002/changelog?startAt=0&maxResults=100',
      '/rest/api/3/issue/10003/changelog?startAt=0&maxResults=100',
      '/rest/api/3/issue/10005/changelog?startAt=0&maxResults=100',
      '/rest/api/3/issue/10042/changelog?startAt=0&maxResults=100',
      '/rest/api/3/issue/10042/changelog?startAt=4&maxResults=100',
    ]);
    const page = JSON.parse(await readFile(join(dir, 'search-0003.json'), 'utf8'));
    expect(page).toMatchObject({ isLast: true, issues: [{ id: '10042', key: 'FLT-7' }] });
    for (const file of await readdir(dir)) expect((await stat(join(dir, file))).mode & 0o777).toBe(0o600);
    expect((await stat(dir)).mode & 0o777).toBe(0o700);
  });

  it('reads a stored run back, every changelog oldest first, without the network', async () => {
    const { dir } = await fetchInto('read-back');
    await jira.close();
    const run = await readRun(dir);
    expect(run).toMatchObject({ projectKey: 'FLT', sizeField: 'customfield_10016', site: jira.url });
    expect(run.issues.map((i) => i.key)).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-5', 'FLT-7']);
    expect(run.changelogs.get('10042')?.map((h) => h.id)).toEqual(['10201', '10202', '10203', '10204', '10205', '10206']);
    expect(run.changelogs.get('10001')).toEqual([]);
    jira = await startFakeJira(); // for afterEach
  });

  it('sends Basic auth and keeps the token and every email out of every file', async () => {
    const { dir } = await fetchInto('secrets');
    expect(jira.requests.every((r) => r.authorized)).toBe(true);
    const basic = Buffer.from(`${FAKE_EMAIL}:${FAKE_TOKEN}`).toString('base64');
    for (const file of await readdir(dir)) {
      const text = await readFile(join(dir, file), 'utf8');
      for (const secret of [FAKE_TOKEN, basic, FAKE_EMAIL, 'jan@example.org']) expect(text, file).not.toContain(secret);
    }
    expect(await readFile(join(dir, 'search-0002.json'), 'utf8')).toContain('"emailAddress":null'); // FLT-3's assignee is Jan
  });

  it('refuses an issue id that is not a number, before it reaches a path', async () => {
    const hostile = { issues: FLEET.issues.slice(0, 1).map((issue) => ({ ...issue, id: '../../../escaped' })), changelogs: {} };
    const { dir, error } = await fetchInto('hostile', { fixture: hostile });
    expect((error as Error).message).toMatch(/^Jira answered GET \/rest\/api\/3\/search\/jql\?.* with a body this command does not understand\.$/);
    expect(jira.requests.some((r) => r.path.includes('escaped'))).toBe(false);
    expect(await readdir(root)).not.toContain('escaped');
    expect(await readdir(dir)).not.toContain('fetched.json');
  });

  it.each<[string, 'search' | 'changelog']>([
    ['a search page token that repeats', 'search'],
    ['an empty changelog page that is not the last', 'changelog'],
  ])('stops when Jira does not move on: %s', async (_name, stall) => {
    const { error } = await fetchInto(`stall-${stall}`, { stall });
    expect((error as Error).message).toMatch(/^Jira answered GET .* without moving on after .*\. Nothing was written to wilco\.$/);
    expect(jira.requests.length).toBeLessThan(10);
  });

  it('holds only invented data in the fixture', async () => {
    const text = await readFile(new URL('../../test/fixtures/jira/fleet.json', import.meta.url), 'utf8');
    expect(text).not.toContain('atlassian.net');
    expect([...new Set(text.match(/[\w.+-]+@[\w-]+\.[\w.]+/g))]).toEqual(['jan@example.org']);
    expect([...new Set(text.match(/\b(?:712020|557058):[\w-]+/g))].sort()).toEqual([
      '557058:f0000000-0000-4000-8000-automation01', '712020:0f6a1c9e-3b1d-4c2a-9a51-anna00000001', '712020:2a8b7c66-4d3e-4f1a-9b0c-piot00000002',
      '712020:5c7e2b10-8a44-4e0f-b3d2-tomr00000004', '712020:9d3e4f55-1c2b-4a6d-8e7f-jans00000003',
    ]);
  });

  it('stops on 401 at /myself, says so, and leaves no fetched.json', async () => {
    const { dir, error } = await fetchInto('refused', {}, { email: FAKE_EMAIL, token: 'wrong-token' });
    expect(error).toEqual(new ImportRefused('Jira refused the credentials (401) on GET /rest/api/3/myself. Check JIRA_EMAIL and JIRA_API_TOKEN.'));
    expect(await readdir(dir)).not.toContain('fetched.json');
    expect(jira.requests).toHaveLength(1);
  });

  it('stops on 429 with Retry-After, the reason and how far it got', async () => {
    const { dir, error } = await fetchInto('limited', {
      fail: { path: /\/issue\/10005\/changelog/, status: 429, headers: { 'retry-after': '30', 'ratelimit-reason': 'jira-burst-based' } },
    });
    expect((error as Error).message).toBe(
      'Jira answered 429 on GET /rest/api/3/issue/10005/changelog?startAt=0&maxResults=100 (Retry-After 30, jira-burst-based) after 3 search pages and 3 of 5 changelogs. Nothing was written to wilco; run again later.',
    );
    const files = await readdir(dir);
    expect(files).toContain('failed.json');
    expect(files).not.toContain('fetched.json');
    await expect(readRun(dir)).rejects.toThrow(/did not finish fetching/);
  });

  it('stops on any other answer, a 500 included', async () => {
    const { error } = await fetchInto('broken', { fail: { path: /search\/jql/, status: 500 } });
    expect((error as Error).message).toBe('Jira answered 500 on GET ' + jira.requests[1]?.path + ' after 0 search pages and 0 of 0 changelogs. Nothing was written to wilco.');
  });

  it('stops on isLast', async () => {
    const { summary } = await fetchInto('pages', { searchPage: 5 });
    expect(summary?.issues).toBe(5);
    expect(jira.requests.filter((r) => r.path.includes('search/jql'))).toHaveLength(1);
  });

  it('treats a page without a token and without isLast as the last page', async () => {
    const { summary } = await fetchInto('no-token', { omitIsLast: true });
    expect(summary?.issues).toBe(5);
    expect(jira.requests.filter((r) => r.path.includes('search/jql'))).toHaveLength(3);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test jira-site`
Expected: FAIL: cannot find module `./jira-site.js`.

- [ ] **Step 3: Implement**

`jira-types.ts` as the Interfaces say. In `jira-site.ts`: `siteOf` (messages: `--site is required: the address of the Jira site to read, such as https://your-site.atlassian.net. There is no default.`, `--site must be the bare address of a Jira site, such as https://your-site.atlassian.net.`, `--site must use https (plain http only for localhost).`), `credentialsFrom` (`JIRA_EMAIL is required in the environment.`, the same for the token), `fetchProject` and `readRun` following decisions 3, 4 and 22, with the one `get` above and `writeFile(path, withoutEmails(text), { mode: 0o600, flag: 'wx' })` after `mkdir(dir, { recursive: true, mode: 0o700 })`: the response text, never `JSON.stringify(body)`. Each page is written, then parsed with its schema; only a parsed issue `id` builds a changelog path or file name. Queries are built with `URLSearchParams`. Paging keeps the set of page tokens seen and the count of pages, and stops as decision 22 says. The `failed.json` body is `{ request: 'GET <path>', status, retryAfter, reason, body }` with Jira's error text cut to 10,000 characters, never a header (the only file written with `JSON.stringify`, of a small object of strings). `readRun` refuses a folder without `fetched.json` with `<dir> did not finish fetching: fetch again.`, parses each file with the Task 3 schemas, orders search pages by number and changelog pages by `startAt`.

Edge cases this task pins: the site rules, the credential variables, paging by token and by `startAt`, a missing token as the end, paging that does not move on, a hostile issue id, mode `0600`/`0700`, no secret and no email in a file, the 401, 429 and 500 stops with their exact messages, `readRun` refusing a partial fetch, a fixture of invented data only.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test jira-site adf-markdown && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass, `renders the description of FLT-7 as a whole` included.

Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/import/adf-markdown.spec.ts`, `apps/api/src/import/jira-types.ts`, `apps/api/src/import/jira-site.ts`, `apps/api/src/import/jira-site.spec.ts`, `apps/api/test/fixtures/jira/fleet.json`, `apps/api/test/support/fake-jira.ts`. Suggested message: `feat(api): the Jira site client and a fake Jira for tests`.

---

### Task 4: The mapper

**Files:**
- Create: `apps/api/src/import/jira-mapper.ts`, `apps/api/src/import/jira-mapper.spec.ts`, `apps/api/src/import/findings.ts` (the `Finding` type only; Task 5 adds the rest)

**Interfaces:**
- Consumes: `adfToMarkdown`, the Task 3 types, decisions 9 to 16, 18, 19.
- Produces in `findings.ts`, exactly:

```ts
export type MappedField = 'status' | 'resolution' | 'type' | 'priority' | 'size' | 'person';
export type Finding =
  | { kind: 'mapped'; field: MappedField }
  | { kind: 'unmapped'; field: MappedField; value: string }
  | { kind: 'ignored_field' | 'display_only' | 'replay_mismatch' | 'cut'; field: string }
  | { kind: 'description_text' | 'missing_author' | 'before_created' | 'same_instant' | 'parent_skipped' | 'long_description' | 'issue_changed_since_first_import' }
  | { kind: 'unknown_adf_node'; value: string }
  | { kind: 'skipped_issue' | 'placeholder' | 'ambiguous_person' | 'app_account'; value: string };
```

- Produces in `jira-mapper.ts`, exactly as signatures:

```ts
export const UNKNOWN_ACCOUNT = 'wilco:missing-author'; // never a Jira accountId; Jira's own 'unknown' is an account of its own (decision 16)
export const UNKNOWN_NAME = 'Unknown Jira user';
export type ProjectShape = {
  key: string;
  types: readonly { id: string; name: string; level: 'epic' | 'standard' }[];
  statuses: readonly { id: string; name: string; category: 'todo' | 'in_progress' | 'done'; resolutions: readonly string[] }[];
};
export type MapContext = { source: string; project: ProjectShape; people: ReadonlyMap<string, string>; sizeField: string | null };
export type ImportedIssue = {
  externalId: string; number: number; title: string; description: string;
  typeId: string; statusId: string; resolution: string | null; resolvedAt: string | null;
  priority: 'highest' | 'high' | 'medium' | 'low' | 'lowest'; labels: string[]; size: 'XS' | 'S' | 'M' | 'L' | 'XL' | null;
  reporterId: string; assigneeId: string | null; createdAt: string; updatedAt: string;
};
export type ImportedEvent = {
  externalId: string;
  request: string; // the Jira history id, or '<issueId>:created': one request_id per value (decision 10)
  occurredAt: string;
  actorId: string;
  kind: 'created' | 'field_changed' | 'transitioned';
  field: string | null;
  oldValue: unknown; newValue: unknown; // null: none
  oldDisplay: string | null; newDisplay: string | null;
  meta: Record<string, string>;
};
export type Mapped = { issue: ImportedIssue; events: ImportedEvent[]; findings: Finding[] };
// '2026-03-02T09:14:05.123+0000' → '2026-03-02T09:14:05.123Z'; null when it does not parse (decision 18).
export function jiraTime(text: string): string | null;
// Strips NUL and replaces lone surrogates (decision 13); `changed` says whether anything was.
export function clean(text: string): { text: string; changed: boolean };
// Every account the issue and its changelog name, by accountId (decision 16): its display name (decision 16's two passes, cleaned as decision 13 says) and whether it is an app. UNKNOWN_ACCOUNT is in it whenever a history has no author or the issue has neither reporter nor creator.
export function accountsOf(issue: JiraIssue, histories: readonly JiraHistory[]): Map<string, { name: string; app: boolean }>;
// One issue as wilco rows, or the reason it is skipped. Pure.
export function mapIssue(issue: JiraIssue, histories: readonly JiraHistory[], context: MapContext): Mapped | { skipped: Finding[] };
```

- [ ] **Step 1: Write the failing test**

```ts
// apps/api/src/import/jira-mapper.spec.ts
const ANNA = '712020:0f6a1c9e-3b1d-4c2a-9a51-anna00000001';
const PIOTR = '712020:2a8b7c66-4d3e-4f1a-9b0c-piot00000002';
const JAN = '712020:9d3e4f55-1c2b-4a6d-8e7f-jans00000003';
const TOM = '712020:5c7e2b10-8a44-4e0f-b3d2-tomr00000004';
const BOT = '557058:f0000000-0000-4000-8000-automation01';
const SHAPE: ProjectShape = {
  key: 'FLT',
  types: [
    { id: 'ty-task', name: 'Task', level: 'standard' },
    { id: 'ty-bug', name: 'Bug', level: 'standard' },
    { id: 'ty-epic', name: 'Epic', level: 'epic' },
  ],
  statuses: [
    { id: 'st-todo', name: 'To do', category: 'todo', resolutions: [] },
    { id: 'st-reopened', name: 'Reopened', category: 'todo', resolutions: [] },
    { id: 'st-progress', name: 'In progress', category: 'in_progress', resolutions: [] },
    { id: 'st-review', name: 'Code review', category: 'in_progress', resolutions: [] },
    { id: 'st-done', name: 'Done', category: 'done', resolutions: [] },
    { id: 'st-closed', name: 'Closed', category: 'done', resolutions: ['Duplicate', "Won't do", 'No repro'] },
  ],
};
const PEOPLE = new Map([[ANNA, 'u-anna'], [PIOTR, 'u-piotr'], [JAN, 'u-jan'], [TOM, 'u-tom'], [BOT, 'u-bot'], [UNKNOWN_ACCOUNT, 'u-unknown']]);
const CONTEXT: MapContext = { source: 'jira:jira.example.net', project: SHAPE, people: PEOPLE, sizeField: 'customfield_10016' };
const issueOf = (key: string) => {
  const raw = FLEET.issues.find((i) => i.key === key);
  if (!raw) throw new Error(key);
  return { issue: jiraIssueSchema.parse(raw), histories: (FLEET.changelogs[raw.id] ?? []).map((h) => jiraHistorySchema.parse(h)) };
};
const mapped = (key: string, context = CONTEXT): Mapped => {
  const { issue, histories } = issueOf(key);
  const result = mapIssue(issue, histories, context);
  if ('skipped' in result) throw new Error(`${key} was skipped`);
  return result;
};

describe('jiraTime', () => {
  it('reads any offset as UTC, keeps milliseconds, and refuses what does not parse', () => {
    expect(jiraTime('2026-03-02T09:14:05.123+0000')).toBe('2026-03-02T09:14:05.123Z');
    expect(jiraTime('2026-02-24T10:00:00.000+0100')).toBe('2026-02-24T09:00:00.000Z');
    expect(jiraTime('2026-02-24T10:00:00.000-0530')).toBe('2026-02-24T15:30:00.000Z');
    expect(jiraTime('2026-02-24T10:00:00.000Z')).toBe('2026-02-24T10:00:00.000Z');
    expect(jiraTime('yesterday')).toBeNull();
  });
});

describe('accountsOf', () => {
  it('collects every account by id, marks apps, and names a missing author', () => {
    const { issue, histories } = issueOf('FLT-5');
    expect(accountsOf(issue, histories)).toEqual(new Map([
      [ANNA, { name: 'Anna K.', app: false }],
      [BOT, { name: 'Automation for Jira', app: true }],
      [UNKNOWN_ACCOUNT, { name: UNKNOWN_NAME, app: false }],
    ]));
  });
  it('takes accounts from assignee items too, with the name they had then', () => {
    const { issue, histories } = issueOf('FLT-7');
    expect([...accountsOf(issue, histories).keys()].sort()).toEqual([ANNA, JAN, PIOTR, TOM].sort());
  });
  it('names the unknown account for an issue with neither reporter nor creator', () => {
    const { issue } = issueOf('FLT-1');
    expect(accountsOf({ ...issue, fields: { ...issue.fields, reporter: null } }, []).get(UNKNOWN_ACCOUNT)).toEqual({ name: UNKNOWN_NAME, app: false });
  });
  it('prefers the name an account has now to the name an item gave it then', () => {
    const { issue, histories } = issueOf('FLT-2');
    const renamed = histories.map((h) => ({ ...h, items: h.items.map((i) => (i.field === 'assignee' ? { ...i, toString: 'Tom Old-Name' } : i)) }));
    expect(accountsOf(issue, renamed).get(TOM)?.name).toBe('Tom R.');
  });
});

describe('mapIssue', () => {
  it('maps FLT-7 to the issue as it is now, with its original times and people', () => {
    expect(mapped('FLT-7').issue).toEqual({
      externalId: '10042',
      number: 7,
      title: 'Sync berth schedule from Harbour every 15 minutes',
      description: expect.stringMatching(/^## Why\n\nBerth times in Fleet are \*\*often stale\*\*/),
      typeId: 'ty-task',
      statusId: 'st-done',
      resolution: null, // "Done" is not on the list of Done, which has none
      resolvedAt: '2026-03-09T16:40:12.004Z',
      priority: 'high',
      labels: ['backend', 'harbour-sync'],
      size: null, // 3 story points: decision 14
      reporterId: 'u-anna',
      assigneeId: 'u-tom',
      createdAt: '2026-03-02T09:14:05.123Z',
      updatedAt: '2026-03-09T16:40:12.004Z',
    });
  });

  it('writes one event per item it has a home for, oldest first, one request per Jira change', () => {
    const { events } = mapped('FLT-7');
    expect(events.map((e) => [e.request, e.externalId, e.kind, e.field])).toEqual([
      ['10042:created', '10042:created', 'created', null],
      ['10201', '10201:0', 'transitioned', 'status'],
      ['10201', '10201:1', 'field_changed', 'assignee'],
      ['10202', '10202:0', 'field_changed', 'description'],
      ['10202', '10202:1', 'field_changed', 'size'],
      ['10203', '10203:0', 'field_changed', 'labels'],
      ['10203', '10203:1', 'field_changed', 'priority'],
      ['10204', '10204:0', 'field_changed', 'title'], // 10204:1 is Sprint: no home
      ['10205', '10205:0', 'field_changed', 'assignee'],
      ['10206', '10206:0', 'transitioned', 'status'],
      ['10206', '10206:1', 'field_changed', 'resolution'],
    ]);
    expect(events[0]).toEqual({ externalId: '10042:created', request: '10042:created', occurredAt: '2026-03-02T09:14:05.123Z', actorId: 'u-anna', kind: 'created', field: null, oldValue: null, newValue: null, oldDisplay: null, newDisplay: null, meta: {} });
    expect(events.find((e) => e.externalId === '10201:0')).toMatchObject({ occurredAt: '2026-03-02T09:30:00.500Z', actorId: 'u-anna', oldValue: 'st-todo', newValue: 'st-progress', oldDisplay: 'To do', newDisplay: 'In progress' });
    expect(events.find((e) => e.externalId === '10201:1')).toMatchObject({ oldValue: null, newValue: 'u-piotr', oldDisplay: null, newDisplay: null });
    expect(events.find((e) => e.externalId === '10203:0')).toMatchObject({ oldValue: ['backend'], newValue: ['backend', 'harbour-sync'], oldDisplay: 'backend', newDisplay: 'backend, harbour-sync' });
    expect(events.find((e) => e.externalId === '10203:1')).toMatchObject({ oldValue: 'medium', newValue: 'high', oldDisplay: 'medium', newDisplay: 'high' });
    expect(events.find((e) => e.externalId === '10204:0')).toMatchObject({ actorId: 'u-jan', oldValue: 'Sync berth schedule from Harbour', newDisplay: 'Sync berth schedule from Harbour every 15 minutes' });
  });

  it('keeps what it cannot map as display text, and says so', () => {
    const { events, findings } = mapped('FLT-7');
    expect(events.find((e) => e.externalId === '10202:0')).toMatchObject({ oldValue: 'Berth times are often stale.', oldDisplay: null, newDisplay: null, meta: { format: 'jira_text' } });
    expect(events.find((e) => e.externalId === '10202:1')).toMatchObject({ oldValue: null, newValue: null, oldDisplay: null, newDisplay: '3' });
    expect(events.find((e) => e.externalId === '10206:1')).toMatchObject({ oldValue: null, newValue: null, oldDisplay: null, newDisplay: 'Done' });
    expect(findings).toEqual(expect.arrayContaining([
      { kind: 'unmapped', field: 'resolution', value: 'Done' },
      { kind: 'unmapped', field: 'size', value: '3' },
      { kind: 'display_only', field: 'size' },
      { kind: 'display_only', field: 'resolution' },
      { kind: 'description_text' },
      { kind: 'ignored_field', field: 'Sprint' },
    ]));
  });

  it('never stores a name, an email or an account id in meta', () => {
    for (const key of ['FLT-1', 'FLT-2', 'FLT-3', 'FLT-5', 'FLT-7'])
      for (const event of mapped(key).events) {
        const text = JSON.stringify(event.meta);
        for (const forbidden of ['Anna', 'Piotr', 'Jan', 'Tom', '@', '712020', '557058']) expect(text, key).not.toContain(forbidden);
      }
  });

  it('falls back to the first status of the category and the first standard type, and keeps the Jira name in history', () => {
    const { issue, events, findings } = mapped('FLT-3');
    expect(issue).toMatchObject({ typeId: 'ty-task', statusId: 'st-progress', priority: 'highest', assigneeId: 'u-jan', labels: ['harbour', 'planning'] });
    expect(events.find((e) => e.externalId === '10102:0')).toMatchObject({ kind: 'transitioned', oldValue: 'st-todo', newValue: null, oldDisplay: 'To do', newDisplay: 'Blocked' });
    expect(events.map((e) => e.externalId)).toEqual(['10003:created', '10102:0', '10102:2']); // 10102:1 is Rank
    // A type is an id field of history(): the unmapped side is display text only, never Jira's id or name as a value.
    expect(events.find((e) => e.externalId === '10102:2')).toEqual(expect.objectContaining({ kind: 'field_changed', field: 'type', oldValue: 'ty-task', newValue: null, oldDisplay: 'Task', newDisplay: 'Story' }));
    expect(findings).toEqual(expect.arrayContaining([
      { kind: 'unmapped', field: 'status', value: 'Blocked' },
      { kind: 'unmapped', field: 'type', value: 'Story' },
      { kind: 'display_only', field: 'type' },
      { kind: 'ignored_field', field: 'Rank' },
      { kind: 'parent_skipped' },
    ]));
  });

  it('credits the creation to the creator and the issue to the reporter', () => {
    const { issue, events } = mapped('FLT-2');
    expect(issue.reporterId).toBe('u-piotr');
    expect(events[0]).toMatchObject({ kind: 'created', actorId: 'u-anna' });
    const { issue: raw, histories } = issueOf('FLT-1');
    expect(mapIssue({ ...raw, fields: { ...raw.fields, reporter: null } }, histories, CONTEXT)).toMatchObject({ issue: { reporterId: 'u-unknown' }, events: [{ actorId: 'u-unknown' }] });
  });

  it('never leaves an issue in a status with resolutions without one of them', () => {
    const { issue, histories } = issueOf('FLT-5');
    const closed = (resolution: unknown) => mapIssue({ ...issue, fields: { ...issue.fields, resolution } }, histories, CONTEXT);
    expect(closed({ name: 'Fixed' })).toMatchObject({
      issue: { statusId: 'st-done', resolution: null, resolvedAt: '2026-03-01T15:00:00.000Z' },
      findings: expect.arrayContaining([{ kind: 'unmapped', field: 'resolution', value: 'Fixed' }, { kind: 'unmapped', field: 'status', value: 'Closed' }]),
    });
    expect(closed(null)).toMatchObject({ issue: { statusId: 'st-done', resolution: null }, findings: expect.arrayContaining([{ kind: 'unmapped', field: 'resolution', value: '(none)' }]) });
    const noPlainDone = { ...CONTEXT, project: { ...SHAPE, statuses: SHAPE.statuses.filter((s) => s.id !== 'st-done') } };
    expect(mapIssue({ ...issue, fields: { ...issue.fields, resolution: { name: 'Fixed' } } }, histories, noPlainDone)).toEqual({ skipped: [{ kind: 'skipped_issue', value: 'FLT-5' }] });
  });

  it('removes what PostgreSQL cannot store, and cuts by code points', () => {
    const { issue, histories } = issueOf('FLT-7');
    const odd = histories.map((h) => (h.id === '10204' ? { ...h, items: h.items.map((i) => (i.field === 'summary' ? { ...i, toString: 'Sync\u0000 berths \ud800' } : i)) } : h));
    const result = mapIssue({ ...issue, fields: { ...issue.fields, summary: `${'🚢'.repeat(300)}\u0000` } }, odd, CONTEXT) as Mapped;
    expect(result.issue.title).toBe('🚢'.repeat(255));
    expect(result.events.find((e) => e.externalId === '10204:0')).toMatchObject({ newValue: 'Sync berths �', newDisplay: 'Sync berths �' });
    expect(JSON.stringify(result)).not.toContain('\\u0000');
    expect(result.findings).toEqual(expect.arrayContaining([{ kind: 'cut', field: 'title' }]));
  });

  it('maps a resolution on the status list in its own spelling, and an unknown priority to medium', () => {
    const { issue, events, findings } = mapped('FLT-5');
    expect(issue).toMatchObject({ typeId: 'ty-epic', statusId: 'st-closed', resolution: "Won't do", resolvedAt: '2026-03-01T15:00:00.000Z', priority: 'medium' });
    expect(events.find((e) => e.externalId === '10103:0')).toMatchObject({ actorId: 'u-bot', oldValue: 'medium', newValue: null, newDisplay: 'Critical' });
    expect(events.find((e) => e.externalId === '10104:1')).toMatchObject({ actorId: 'u-unknown', newValue: "Won't do", newDisplay: "Won't do" });
    expect(findings).toEqual(expect.arrayContaining([{ kind: 'unmapped', field: 'priority', value: 'Critical' }, { kind: 'missing_author' }]));
  });

  it('notices when the changelog does not land on the current value', () => {
    expect(mapped('FLT-2').findings).toContainEqual({ kind: 'replay_mismatch', field: 'priority' }); // the changelog ends at Low, Jira says High
    expect(mapped('FLT-7').findings.filter((f) => f.kind === 'replay_mismatch')).toEqual([]);
  });

  it('reads a creation time in another offset as UTC', () => {
    expect(mapped('FLT-2').issue.createdAt).toBe('2026-02-24T09:00:00.000Z');
  });

  it('maps a size option, and only XS to XL', () => {
    const { issue, histories } = issueOf('FLT-1');
    const withSize = (value: unknown) => mapIssue({ ...issue, fields: { ...issue.fields, customfield_10016: value } }, histories, CONTEXT);
    expect(withSize({ id: '1', value: 'm' })).toMatchObject({ issue: { size: 'M' } });
    expect(withSize({ id: '1', value: 'XXL' })).toMatchObject({ issue: { size: null }, findings: expect.arrayContaining([{ kind: 'unmapped', field: 'size', value: 'XXL' }]) });
    expect(mapIssue({ ...issue, fields: { ...issue.fields, customfield_10016: { id: '1', value: 'S' } } }, histories, { ...CONTEXT, sizeField: null })).toMatchObject({ issue: { size: null } });
  });

  it('cuts a title and labels to the limits, and says so', () => {
    const { issue, histories } = issueOf('FLT-1');
    const result = mapIssue({ ...issue, fields: { ...issue.fields, summary: ` ${'x'.repeat(300)} `, labels: ['y'.repeat(51), ...Array.from({ length: 25 }, (_, i) => `l${i}`)] } }, histories, CONTEXT);
    expect(result).toMatchObject({ issue: { title: 'x'.repeat(255), labels: ['y'.repeat(50), ...Array.from({ length: 19 }, (_, i) => `l${i}`)] } });
    expect((result as Mapped).findings).toEqual(expect.arrayContaining([{ kind: 'cut', field: 'title' }, { kind: 'cut', field: 'labels' }]));
  });

  it('reads a labels item with a null side as no labels', () => {
    const { issue, histories } = issueOf('FLT-7');
    const fromNothing = histories.map((h) => ({ ...h, items: h.items.map((i) => (i.field === 'labels' ? { ...i, fromString: null } : i)) }));
    expect((mapIssue(issue, fromNothing, CONTEXT) as Mapped).events.find((e) => e.externalId === '10203:0')).toMatchObject({ oldValue: [], oldDisplay: '' });
  });

  it('names unknown rich text nodes', () => {
    expect(mapped('FLT-1')).toMatchObject({ issue: { description: 'List every berth with its ETA.\n\nkept as text' }, findings: expect.arrayContaining([{ kind: 'unknown_adf_node', value: 'futureWidget' }]) });
  });

  it('skips an issue of another project, or one whose time does not parse', () => {
    const { issue, histories } = issueOf('FLT-1');
    expect(mapIssue({ ...issue, key: 'HRB-1' }, histories, CONTEXT)).toEqual({ skipped: [{ kind: 'skipped_issue', value: 'HRB-1' }] });
    expect(mapIssue({ ...issue, fields: { ...issue.fields, created: 'never' } }, histories, CONTEXT)).toEqual({ skipped: [{ kind: 'skipped_issue', value: 'FLT-1' }] });
  });

  it('counts every value it mapped, per field', () => {
    const counts = (field: string) => mapped('FLT-7').findings.filter((f) => f.kind === 'mapped' && f.field === field).length;
    expect([counts('status'), counts('priority'), counts('type')]).toEqual([5, 3, 1]); // status: the issue, 10201 from/to, 10206 from/to; priority: the issue, 10203 from/to
  });
});
```

`jiraIssueSchema` and `jiraHistorySchema` are the Task 3 schemas.

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test jira-mapper`
Expected: FAIL: cannot find module `./jira-mapper.js`.

- [ ] **Step 3: Implement**

`mapIssue` in this order: check the key prefix and parse `created` and `updated` (else skipped); map the current state (decision 13), recording a `mapped` or `unmapped` finding per value, then apply the resolution invariant (decision 13: the fallback to a plain done status, or skipped); pass every Jira string through `clean` and cut by code points; convert the description (decision 20); build the created event (decision 11: the creator, else the reporter, else `UNKNOWN_ACCOUNT`; the issue's reporter the other way round); then for each history, oldest first, its `occurredAt` (`before_created` when older than `createdAt`, `same_instant` when equal to the previous history's), its actor through `people` (`missing_author` when absent), and one event per item with a home (decision 12), each mapped `from`/`to` recording `mapped` or `unmapped` and an unmapped one adding `display_only` for its field once per event; items without a home add `ignored_field` with Jira's `field` name. Then the replay check (decision 19) and `parent_skipped`. `app_account` is not recorded here: `matchPeople` records it once per account (Task 6), and the report counts that. Matching names: trim and lower-case on both sides.

Edge cases this task pins: everything in the test; `null` everywhere Jira may send `null` (facts §4: every item string may be null); an item whose `fieldId` is absent is matched on `field` (lower case) instead; a type item stores wilco type ids or `null`, never Jira's id or name; the resolution invariant of the write path; NUL and lone surrogates.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass.

Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/import/jira-mapper.ts`, `apps/api/src/import/jira-mapper.spec.ts`, `apps/api/src/import/findings.ts`. Suggested message: `feat(api): map Jira issues and changelogs to wilco issues and history`.

---

### Task 5: The findings report

**Files:**
- Modify: `apps/api/src/import/findings.ts`
- Create: `apps/api/src/import/findings.spec.ts`

**Interfaces:**
- Consumes: `Finding` (Task 4), decision 21.
- Produces, exactly as signatures:

```ts
export type RunCounts = { issues: number; events: number; skipped: number; placeholders: number };
// Unmapped findings, the number the audit entry carries (decision 24).
export function unmappedCount(findings: readonly Finding[]): number;
// The report the command prints and writes to report-<stamp>-<hex>.md. Pure; rows in each table sorted by count descending, then by name.
export function renderReport(input: { runId: string; projectKey: string; replay: boolean; counts: RunCounts; findings: readonly Finding[] }): string;
```

- [ ] **Step 1: Write the failing test**

```ts
// apps/api/src/import/findings.spec.ts
const RUN = { runId: '019aa0c0-0000-7000-8000-000000000001', projectKey: 'FLT', replay: false, counts: { issues: 5, events: 22, skipped: 1, placeholders: 2 } };

describe('renderReport', () => {
  it('writes every section, numbers first, rows by count', () => {
    const findings: Finding[] = [
      { kind: 'mapped', field: 'status' }, { kind: 'mapped', field: 'status' }, { kind: 'unmapped', field: 'status', value: 'Blocked' },
      { kind: 'unmapped', field: 'size', value: '3' }, { kind: 'unmapped', field: 'size', value: '3' }, { kind: 'unmapped', field: 'size', value: '2' },
      { kind: 'mapped', field: 'person' }, { kind: 'placeholder', value: 'Jan S.' }, { kind: 'app_account', value: 'Automation for Jira' },
      { kind: 'ignored_field', field: 'Sprint' }, { kind: 'ignored_field', field: 'Rank' }, { kind: 'ignored_field', field: 'Sprint' },
      { kind: 'display_only', field: 'size' }, { kind: 'description_text' }, { kind: 'replay_mismatch', field: 'priority' }, { kind: 'missing_author' },
      { kind: 'unknown_adf_node', value: 'futureWidget' }, { kind: 'skipped_issue', value: 'HRB-1' }, { kind: 'parent_skipped' },
    ];
    expect(renderReport({ ...RUN, findings })).toBe(
      [
        '# Import of FLT, run 019aa0c0-0000-7000-8000-000000000001',
        'Fetched from Jira. Issues written: 5. History rows written: 22. Issues skipped: 1. Placeholder people created: 2.',
        '## Fields\n\n| Field | Mapped | Unmapped |\n| --- | --- | --- |\n| size | 0 | 3 |\n| status | 2 | 1 |\n| person | 1 | 0 |',
        '## Values that could not be mapped\n\n| Field | Value | Times |\n| --- | --- | --- |\n| size | 3 | 2 |\n| size | 2 | 1 |\n| status | Blocked | 1 |',
        '## No home in issue_event\n\n| Jira field | Items |\n| --- | --- |\n| Sprint | 2 |\n| Rank | 1 |',
        '## People\n\n| Account | Kind |\n| --- | --- |\n| Automation for Jira | app account, placeholder |\n| Jan S. | placeholder |',
        '## What looked wrong in issue_event\n\n| Observation | Times |\n| --- | --- |\n| ignored_field | 3 |\n| description_text | 1 |\n| display_only size | 1 |\n| missing_author | 1 |\n| parent_skipped | 1 |\n| replay_mismatch priority | 1 |',
        '## Rich text\n\n| Unknown node | Times |\n| --- | --- |\n| futureWidget | 1 |',
        '## Issues skipped\n\nHRB-1',
      ].join('\n\n') + '\n',
    );
  });

  it('says "none" for an empty section and names a replay', () => {
    const text = renderReport({ ...RUN, replay: true, counts: { issues: 0, events: 0, skipped: 0, placeholders: 0 }, findings: [] });
    expect(text).toContain('Replayed from the run folder. Issues written: 0. History rows written: 0.');
    expect(text.match(/\n\nNone\.\n/g)).toHaveLength(7);
  });

  it('counts unmapped values for the audit entry', () => {
    expect(unmappedCount([{ kind: 'unmapped', field: 'size', value: '3' }, { kind: 'mapped', field: 'size' }, { kind: 'unmapped', field: 'status', value: 'x' }])).toBe(2);
  });
});
```

The "Fields" table orders by unmapped then mapped, descending, then by field name; the people table lists `app_account` and `ambiguous_person` with the word `placeholder`, as every one of them gets a placeholder, so `app_account` shows there and not in the observations table (decision 19 counts it all the same). The `ignored_field` observation counts all ignored items together; the per-field split is the "No home" table.

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test findings`
Expected: FAIL: `renderReport` is not exported.

- [ ] **Step 3: Implement**

Pure string building with one `table(headers, rows)` helper that replaces every control character (`/[\u0000-\u001f\u007f-\u009f]/g`, newlines and escape sequences included) with a space and escapes `|` in cells, because the report reaches a terminal and Jira users write these strings (decision 21). The "Issues skipped" list goes through the same cleaning. Add to the test: `{ kind: 'unmapped', field: 'status', value: 'In\u001b[31m|Red\nNext' }` renders its cell as `In [31m\|Red Next`.

Edge cases: empty sections ("None."), sort order, replay wording, a value with `|`, a value with control characters.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass.

Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/import/findings.ts`, `apps/api/src/import/findings.spec.ts`. Suggested message: `feat(api): the findings report of a trial import`.

---

### Task 6: Matching Jira people, and placeholders

**Files:**
- Create: `apps/api/src/people/placeholder-users.ts`, `apps/api/test/placeholder-users.e2e-spec.ts`

**Interfaces:**
- Consumes: decisions 16 and 17, `accountsOf`'s output, `UNKNOWN_ACCOUNT`.
- Produces, exactly as signatures:

```ts
export const PLACEHOLDER_DOMAIN = 'placeholder.invalid';
// The placeholder address of one Jira account: derived, so a re-run finds the same row, and no account id is stored (decision 17).
export function placeholderEmail(source: string, accountId: string): string;
export type PeopleMatch = { people: Map<string, string>; created: number; findings: Finding[] };
// Each account to a wilco user id: one internal person of that name (placeholders left out), else a disabled placeholder. Apps always get a placeholder.
export function matchPeople(db: Kysely<DB>, source: string, accounts: ReadonlyMap<string, { name: string; app: boolean }>): Promise<PeopleMatch>;
```

Findings: `mapped person` per matched account; `placeholder` (the name) per account that got one; plus `ambiguous_person` (the name) or `app_account` (the name) where that was the reason. `created` counts rows this call inserted, not rows it found.

- [ ] **Step 1: Write the failing test**

```ts
// apps/api/test/placeholder-users.e2e-spec.ts
const SOURCE = 'jira:jira.example.net';
const ANNA = '712020:0f6a1c9e-3b1d-4c2a-9a51-anna00000001';
const JAN = '712020:9d3e4f55-1c2b-4a6d-8e7f-jans00000003';
const TOM = '712020:5c7e2b10-8a44-4e0f-b3d2-tomr00000004';
const PIOTR = '712020:2a8b7c66-4d3e-4f1a-9b0c-piot00000002';
const BOT = '557058:f0000000-0000-4000-8000-automation01';

describe('matching Jira people', () => {
  let f: Fleet;
  let tom: Person;
  let db: Kysely<DB>;
  beforeAll(async () => {
    f = await startFleet();
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    db = createDb<DB>(TEST_APP_URL);
  });
  afterAll(async () => {
    await db.destroy();
    await f.app.close();
  });
  const accounts = (...entries: [string, string, boolean?][]) => new Map(entries.map(([id, name, app]) => [id, { name, app: app ?? false }]));

  it('matches by display name only, and only one person', async () => {
    const match = await matchPeople(db, SOURCE, accounts([ANNA, 'Anna K.'], [TOM, '  tom r. ']));
    expect(match.people).toEqual(new Map([[ANNA, f.anna.userId], [TOM, tom.userId]]));
    expect(match).toMatchObject({ created: 0, findings: [{ kind: 'mapped', field: 'person' }, { kind: 'mapped', field: 'person' }] });
  });

  it('gives every other account a disabled placeholder, once', async () => {
    const first = await matchPeople(db, SOURCE, accounts([JAN, 'Jan S.'], [BOT, 'Automation for Jira', true], [UNKNOWN_ACCOUNT, UNKNOWN_NAME]));
    const again = await matchPeople(db, SOURCE, accounts([JAN, 'Jan S.'], [BOT, 'Automation for Jira', true], [UNKNOWN_ACCOUNT, UNKNOWN_NAME]));
    expect(first.created).toBe(3);
    expect(again.created).toBe(0);
    expect(again.people).toEqual(first.people);
    const placeholders = await rows(sql<{ name: string; email: string; kind: string; disabled: boolean }>`
      select name, email, kind, disabled_at is not null as disabled from "user" where email like ${'%@' + PLACEHOLDER_DOMAIN} order by name`);
    expect(placeholders).toEqual([
      { name: 'Automation for Jira', email: placeholderEmail(SOURCE, BOT), kind: 'internal', disabled: true },
      { name: 'Jan S.', email: placeholderEmail(SOURCE, JAN), kind: 'internal', disabled: true },
      { name: UNKNOWN_NAME, email: placeholderEmail(SOURCE, UNKNOWN_ACCOUNT), kind: 'internal', disabled: true },
    ]);
    expect(placeholderEmail(SOURCE, JAN)).toMatch(/^jira-[0-9a-f]{24}@placeholder\.invalid$/);
    expect(await rows(sql`select 1 from role_binding where principal_id = any(${[...first.people.values()]}::uuid[])`)).toEqual([]);
    expect(first.findings).toEqual(expect.arrayContaining([{ kind: 'placeholder', value: 'Jan S.' }, { kind: 'app_account', value: 'Automation for Jira' }]));
  });

  it('never matches a placeholder, and gives an app a placeholder even when a person has its name', async () => {
    await signInAs(f.app, 'auto@example.com', 'Automation for Jira');
    const match = await matchPeople(db, 'jira:other.example.net', accounts([JAN, 'Jan S.'], [BOT, 'Automation for Jira', true]));
    expect(match.created).toBe(2); // another site: other placeholders; the first site's Jan S. is not a person to match
    expect(match.people.get(BOT)).not.toBe((await one(sql<{ id: string }>`select id from "user" where email = 'auto@example.com'`)).id);
  });

  it('treats a name two people share as no match', async () => {
    await signInAs(f.app, 'piotr.two@example.com', 'Piotr');
    const match = await matchPeople(db, SOURCE, accounts([PIOTR, 'Piotr']));
    expect(match.people.get(PIOTR)).not.toBe(f.piotr.userId);
    expect(match.findings).toEqual(expect.arrayContaining([{ kind: 'ambiguous_person', value: 'Piotr' }, { kind: 'placeholder', value: 'Piotr' }]));
  });

  it('never uses the email Jira sends', async () => {
    expect(await rows(sql`select 1 from "user" where email = 'jan@example.org'`)).toEqual([]);
  });

  // Two guards: the `.invalid` domain is in no allowed list, so the development sign-in refuses it first; `disabled_at` (asserted above) is the second, which this request cannot reach.
  it('cannot be signed in as: its domain is refused', async () => {
    const answer = await request(f.app.getHttpServer()).post('/api/auth/dev/sign-in').send({ email: placeholderEmail(SOURCE, JAN), name: 'Jan S.' });
    expect(answer.status).not.toBe(200);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test:e2e placeholder-users`
Expected: FAIL: cannot find module `../src/people/placeholder-users.js`.

- [ ] **Step 3: Implement**

One query for the candidates: internal, not placeholder (`email not like '%@placeholder.invalid'`), `lower(btrim(name)) = any($names)`, grouped by the lowered name in JavaScript. For each account in the map's order: app → placeholder; one candidate → match; else placeholder (with `ambiguous_person` when more than one). Placeholder: `insert into "user" (name, email, kind, disabled_at) values (…, now()) on conflict (email) do nothing returning id`, else select by email. The email is `jira-${createHash('sha256').update(`${source}\0${accountId}`).digest('hex').slice(0, 24)}@placeholder.invalid`.

Edge cases this task pins: exact, trimmed, case-insensitive names; ambiguity; apps; placeholders never matched; placeholders per site; re-runs creating nothing; no email from Jira; no role; no sign-in.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test:e2e placeholder-users people && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass, `people.e2e-spec.ts` unchanged.

Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/people/placeholder-users.ts`, `apps/api/test/placeholder-users.e2e-spec.ts`. Suggested message: `feat(api): match Jira people by name, and disabled placeholders for the rest`.

---

### Task 7: The import writer

**Files:**
- Create: `apps/api/src/issues/issue-import.ts`, `apps/api/test/issue-import.e2e-spec.ts`
- Modify: `apps/api/src/access/caller.ts` (`Via` gains `'import'`), `apps/api/src/audit/audit-log.service.ts` (`jira_imported`)

**Interfaces:**
- Consumes: `ImportedIssue`, `ImportedEvent`, `ProjectShape` (Task 4); `liveBindings`, `projectRoleOf`; `AuditLogService.record`; `generateKeyBetween`; decisions 5 to 11, 24.
- Produces in `audit-log.service.ts`: `jira_imported: { runId: string; replay: boolean; issues: number; events: number; placeholders: number; unmapped: number }` in `AuditDetails`, and its keys in `AUDIT_DETAIL_KEYS`.
- Produces in `issues/issue-import.ts`, exactly as signatures:

```ts
export type ImportRun = { runId: string; source: string; replay: boolean; project: { id: string; key: string }; actorId: string };
export type RunTotals = { issues: number; events: number; placeholders: number; unmapped: number };

// The only writer of imported issues and their history (decision 8). Every invariant of the write path that is not about who is calling holds here.
export class IssueImport {
  constructor(db: Kysely<DB>, audit: AuditLogService);
  // Decisions 5, 6, 7: the project exists, `asEmail` is an active internal person who is its Admin, every issue in it was imported from this source; then sets importing_since under the project lock. Throws ImportRefused; records `denied` for a person without the role.
  begin(input: { projectKey: string; asEmail: string; runId: string; source: string; replay: boolean }): Promise<ImportRun>;
  // The project's types and statuses by position, for the mapper.
  shape(run: ImportRun): Promise<ProjectShape>;
  // One issue and its history in one transaction, under the project lock. Nothing already written is written again (decision 9). Answers what it wrote.
  write(run: ImportRun, issue: ImportedIssue, events: readonly ImportedEvent[]): Promise<{ issue: boolean; events: number; existed: boolean }>;
  // Records the run (decision 24); on success, opens the project again.
  finish(run: ImportRun, outcome: 'success' | 'failed', totals: RunTotals): Promise<void>;
}
```

The insert of the history rows, which carries decision 9's conflict target:

```ts
const inserted = await trx
  .insertInto('issue_event')
  .values(events.map((event) => ({
    issue_id: issueId,
    project_id: run.project.id,
    occurred_at: event.occurredAt,
    actor_kind: 'user',
    actor_id: event.actorId,
    via: 'import',
    credential_kind: null,
    credential_id: null,
    client_name: null,
    request_id: requests.get(event.request) ?? newRequest(event.request),
    kind: event.kind,
    field_key: event.field,
    old_value: json(event.oldValue),
    new_value: json(event.newValue),
    old_display: event.oldDisplay,
    new_display: event.newDisplay,
    meta: JSON.stringify(event.meta),
    source: run.source,
    external_id: event.externalId,
  })))
  // The partial unique index (0003) is inferred only when its predicate is repeated.
  .onConflict((oc) => oc.columns(['source', 'external_id']).where('source', 'is not', null).doNothing())
  .returning('id')
  .execute();
```

`json` is `(value: unknown) => (value === null ? null : JSON.stringify(value))`, the same rule as `issue.service.ts`; export it from there rather than copy it. Ranks: `generateKeyBetween(<highest rank in the project>, null)`, read under the lock.

- [ ] **Step 1: Write the failing test**

```ts
// apps/api/test/issue-import.e2e-spec.ts
const SOURCE = 'jira:jira.example.net';
const RUN_ID = '019aa0c0-0000-7000-8000-0000000000a1';

describe('the import writer', () => {
  let f: Fleet;
  let db: Kysely<DB>;
  let writer: IssueImport;
  let run: ImportRun;
  beforeAll(async () => {
    f = await startFleet();
    db = createDb<DB>(TEST_APP_URL);
    writer = new IssueImport(db, new AuditLogService(db));
  });
  afterAll(async () => {
    await db.destroy();
    await f.app.close();
  });
  const issue = (number: number, extra: Partial<ImportedIssue> = {}): ImportedIssue => ({
    externalId: String(10000 + number), number, title: `Imported ${number}`, description: '',
    typeId: f.type('Task').id, statusId: f.status('To do').id, resolution: null, resolvedAt: null,
    priority: 'medium', labels: [], size: null, reporterId: f.anna.userId, assigneeId: null,
    createdAt: '2026-02-23T08:00:00.000Z', updatedAt: '2026-02-23T08:00:00.000Z', ...extra,
  });
  const created = (number: number): ImportedEvent => ({
    externalId: `${10000 + number}:created`, request: `${10000 + number}:created`, occurredAt: '2026-02-23T08:00:00.000Z',
    actorId: f.anna.userId, kind: 'created', field: null, oldValue: null, newValue: null, oldDisplay: null, newDisplay: null, meta: {},
  });
  const change = (number: number, history: string, index: number, extra: Partial<ImportedEvent>): ImportedEvent => ({
    ...created(number), externalId: `${history}:${index}`, request: history, kind: 'field_changed', occurredAt: '2026-02-24T10:00:00.000Z', ...extra,
  });

  it('refuses an unknown person, and a person who cannot administer the project, recording the second', async () => {
    const begin = (asEmail: string) => writer.begin({ projectKey: 'FLT', asEmail, runId: RUN_ID, source: SOURCE, replay: false });
    await expect(begin('nobody@example.com')).rejects.toThrow(new ImportRefused('--as: no active person with that email can administer FLT.'));
    await expect(begin('piotr@example.com')).rejects.toThrow(new ImportRefused('--as: no active person with that email can administer FLT.'));
    expect(await auditRows('jira_imported')).toEqual([expect.objectContaining({ actor_id: f.piotr.userId, outcome: 'denied', via: 'import' })]);
    await expect(writer.begin({ projectKey: 'HRB', asEmail: 'anna@example.com', runId: RUN_ID, source: SOURCE, replay: false })).rejects.toThrow(new ImportRefused('There is no project HRB in wilco: create it from a template first.'));
  });

  it('sets the import lock and hands over the project shape', async () => {
    run = await writer.begin({ projectKey: 'FLT', asEmail: 'anna@example.com', runId: RUN_ID, source: SOURCE, replay: false });
    expect(run).toEqual({ runId: RUN_ID, source: SOURCE, replay: false, project: { id: f.fleet.id, key: 'FLT' }, actorId: f.anna.userId });
    expect(await one(sql<{ locked: boolean }>`select importing_since is not null as locked from project where key = 'FLT'`)).toEqual({ locked: true });
    expect((await writer.shape(run)).statuses.map((s) => s.name)).toEqual(f.fleet.statuses.map((s) => s.name));
  });

  it('keeps the original time, one request per Jira change, and no names', async () => {
    const result = await writer.write(run, issue(7, { createdAt: '2026-03-02T09:14:05.123Z' }), [
      { ...created(7), occurredAt: '2026-03-02T09:14:05.123Z' },
      change(7, '10201', 0, { kind: 'transitioned', field: 'status', oldValue: f.status('To do').id, newValue: f.status('In progress').id, oldDisplay: 'To do', newDisplay: 'In progress', occurredAt: '2026-03-02T09:30:00.500Z' }),
      change(7, '10201', 1, { field: 'assignee', oldValue: null, newValue: f.piotr.userId, occurredAt: '2026-03-02T09:30:00.500Z' }),
      change(7, '10202', 0, { field: 'size', oldValue: null, newValue: null, newDisplay: '3', occurredAt: '2026-03-03T11:47:18.442Z' }),
    ]);
    expect(result).toEqual({ issue: true, events: 4, existed: false });
    const [row] = await rows(sql<{ id: string; number: number; created_via: string; created_at: Date; version: number }>`select id, number, created_via, created_at, version from issue where external_id = '10007'`);
    expect(row).toMatchObject({ number: 7, created_via: 'import', created_at: new Date('2026-03-02T09:14:05.123Z'), version: 1 });
    const events = await eventRows(row?.id);
    expect(events.map((e) => [e.occurred_at.toISOString(), e.via, e.actor_kind, e.credential_kind, e.source, e.external_id])).toEqual([
      ['2026-03-02T09:14:05.123Z', 'import', 'user', null, SOURCE, '10007:created'],
      ['2026-03-02T09:30:00.500Z', 'import', 'user', null, SOURCE, '10201:0'],
      ['2026-03-02T09:30:00.500Z', 'import', 'user', null, SOURCE, '10201:1'],
      ['2026-03-03T11:47:18.442Z', 'import', 'user', null, SOURCE, '10202:0'],
    ]);
    expect(events[1]?.request_id).toBe(events[2]?.request_id);
    expect(new Set(events.map((e) => e.request_id)).size).toBe(3);
    expect(events.every((e) => e.recorded_at > e.occurred_at)).toBe(true);
    expect(events[3]).toMatchObject({ old_value: null, new_value: null, new_display: '3' });
  });

  it('writes an issue and its history once, however often it is given', async () => {
    const before = await eventRows();
    const again = await writer.write(run, issue(7, { title: 'Changed in Jira since' }), [created(7), change(7, '10201', 0, { field: 'title' })]);
    expect(again).toEqual({ issue: false, events: 0, existed: true });
    expect(await eventRows()).toEqual(before);
    const appended = await writer.write(run, issue(7), [change(7, '10207', 0, { field: 'title', oldValue: 'a', newValue: 'b', oldDisplay: 'a', newDisplay: 'b' })]);
    expect(appended).toEqual({ issue: false, events: 1, existed: true });
    expect(await one(sql<{ title: string }>`select title from issue where external_id = '10007'`)).toEqual({ title: 'Imported 7' });
  });

  it('moves the counter above the highest number and keeps ranks in key order', async () => {
    await writer.write(run, issue(2), [created(2)]);
    await writer.write(run, issue(9), [created(9)]);
    expect(await one(sql<{ n: number }>`select next_issue_number as n from project where key = 'FLT'`)).toEqual({ n: 10 });
    const ranked = await rows(sql<{ number: number }>`select number from issue where project_id = ${f.fleet.id} order by rank`);
    expect(ranked.map((r) => r.number)).toEqual([7, 2, 9]); // in the order written, which the command makes key order
  });

  it('keeps a resolution only with a resolved time, and only this project's statuses and types', async () => {
    await writer.write(run, issue(11, { statusId: f.status('Closed').id, resolution: "Won't do", resolvedAt: '2026-03-01T15:00:00.000Z' }), [created(11)]);
    expect(await one(sql<{ resolution: string; resolved_at: Date }>`select resolution, resolved_at from issue where external_id = '10011'`)).toEqual({ resolution: "Won't do", resolved_at: new Date('2026-03-01T15:00:00.000Z') });
    await expect(writer.write(run, issue(12, { resolution: 'Duplicate' }), [created(12)])).rejects.toThrow(/violates check constraint/);
    await expect(writer.write(run, issue(13, { statusId: '019aa0c0-0000-7000-8000-0000000000ff' }), [created(13)])).rejects.toThrow(/violates foreign key constraint/);
    expect(await rows(sql`select 1 from issue where number in (12, 13)`)).toEqual([]);
    expect(await rows(sql`select 1 from issue_event where external_id in ('10012:created', '10013:created')`)).toEqual([]);
  });

  it('records the run with counts only, and opens the project again', async () => {
    await writer.finish(run, 'success', { issues: 4, events: 7, placeholders: 0, unmapped: 1 });
    const [entry] = (await auditRows('jira_imported')).filter((e) => e.outcome === 'success');
    expect(entry).toMatchObject({
      actor_id: f.anna.userId, actor_kind: 'user', via: 'import', credential_kind: null, credential_id: null,
      target_type: 'project', target_id: f.fleet.id, request_id: RUN_ID,
      details: { runId: RUN_ID, replay: false, issues: 4, events: 7, placeholders: 0, unmapped: 1 },
    });
    expect(await one(sql<{ locked: boolean }>`select importing_since is not null as locked from project where key = 'FLT'`)).toEqual({ locked: false });
  });

  it('refuses a project holding issues imported from another site', async () => {
    await expect(writer.begin({ projectKey: 'FLT', asEmail: 'anna@example.com', runId: RUN_ID, source: 'jira:other.example.net', replay: true })).rejects.toThrow(
      new ImportRefused('FLT has issues that were not imported from this Jira site: the trial imports only into a project whose issues all came from it.'),
    );
    expect(await one(sql<{ locked: boolean }>`select importing_since is not null as locked from project where key = 'FLT'`)).toEqual({ locked: false });
  });

  it('refuses a project with issues that were not imported', async () => {
    await createIssue(f, { title: 'Made in wilco' });
    await expect(writer.begin({ projectKey: 'FLT', asEmail: 'anna@example.com', runId: RUN_ID, source: SOURCE, replay: true })).rejects.toThrow(
      new ImportRefused('FLT has issues that were not imported from this Jira site: the trial imports only into a project whose issues all came from it.'),
    );
    expect(await one(sql<{ locked: boolean }>`select importing_since is not null as locked from project where key = 'FLT'`)).toEqual({ locked: false });
  });

  it('leaves the project locked after a failed run, and records the failure', async () => {
    await rows(sql`update project set importing_since = now() where key = 'FLT'`);
    await writer.finish({ ...run, runId: '019aa0c0-0000-7000-8000-0000000000a2' }, 'failed', { issues: 1, events: 1, placeholders: 0, unmapped: 0 });
    expect(await one(sql<{ locked: boolean }>`select importing_since is not null as locked from project where key = 'FLT'`)).toEqual({ locked: true });
    expect((await auditRows('jira_imported')).at(-1)).toMatchObject({ outcome: 'failed' });
  });
});
```

`ImportRefused` comes from `src/import/jira-site.js`; `IssueImport` imports it from there (a plain error class, no cycle).

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test:e2e issue-import`
Expected: FAIL: cannot find module `../src/issues/issue-import.js`.

- [ ] **Step 3: Implement**

`begin`: find the user (`lower(email) = lower($1)`, `kind = 'internal'`, `disabled_at is null`, not a placeholder) and the project by key; no project → refuse; no user → refuse (no entry); `projectRoleOf(await liveBindings(trx, user.id, project.id), project) !== 'Admin'` → record `denied` (actor the person, `via: 'import'`, details `{ runId, replay, issues: 0, events: 0, placeholders: 0, unmapped: 0 }`) after the transaction, then refuse with the same message as an unknown email. Under `select … for no key update` of the project row: refuse when `exists (select 1 from issue where project_id = $1 and source is distinct from $source)` (decision 5), else `update project set importing_since = coalesce(importing_since, now())`. `write`: lock the project row; `insert into issue … on conflict (source, external_id) where source is not null do nothing returning id`; when nothing came back, select the existing id (`existed: true`) and skip the counter and the rank; else move the counter (`greatest(next_issue_number, number + 1)`); insert the events (listing above); count the returned ids. `finish`: record the entry with `executor` the plain connection; on `success` set `importing_since = null`.

Widen `Via` in `access/caller.ts` to `'web' | 'mcp' | 'import'` with a comment that only the import's audit entry uses `'import'`. Add `jira_imported` to `AuditDetails` and `AUDIT_DETAIL_KEYS`.

Edge cases this task pins: everything in Review Focus 3 and 5 at the writer's level; the database's own checks (composite foreign key, resolution check) stopping a bad row with nothing written; the denied entry; the lock kept after a failure.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api build && pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass; `write-path.spec.ts` sees the writes of `issues/issue-import.ts` under `src/issues` and none outside.

Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/issues/issue-import.ts`, `apps/api/src/issues/issue.service.ts` (the exported `json`), `apps/api/src/access/caller.ts`, `apps/api/src/audit/audit-log.service.ts`, `apps/api/test/issue-import.e2e-spec.ts`. Suggested message: `feat(api): the import writer, inside the one write path`.

---

### Task 8: The command

**Files:**
- Create: `apps/api/src/import/run-import.ts`, `apps/api/src/import/import-cli.ts`, `apps/api/test/import-jira.e2e-spec.ts`
- Modify: `apps/api/package.json` (script `import:jira`), `.gitignore` (`.wilco-import/`), `.dockerignore` (`**/.wilco-import`)

**Interfaces:**
- Consumes: everything of Tasks 2 to 7; `createDb`, `assertApplicationRole`, `RoleGuardError`; decisions 1 to 3, 21, 23.
- Produces, exactly:

```ts
// apps/api/src/import/import-cli.ts
import { runImport } from './run-import.js';

process.exitCode = await runImport(process.argv.slice(2), process.env, {
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
});
```

```ts
// apps/api/src/import/run-import.ts
export type ImportIo = { out: (text: string) => void; err: (text: string) => void };
// The whole command: 0 when the import finished, 1 for a refusal or a stop, with one line on `err` saying why. Never throws.
export function runImport(argv: readonly string[], env: NodeJS.ProcessEnv, io: ImportIo): Promise<number>;
```

Order inside `runImport`, each step refusing with `ImportRefused`: drop one leading `--`; `parseArgs` (strict; its errors are mapped by `code` to the fixed messages of decision 23, never passed through: the positional one quotes the value); `NODE_ENV` not `development` or `test` → `The trial import runs on a development instance only (NODE_ENV must be development or test).`; `MIGRATION_DATABASE_URL` set → `MIGRATION_DATABASE_URL must not be set: the import connects as the application role.`; `DATABASE_URL` missing → `DATABASE_URL is required in the environment.`; `--project` not `^[A-Z][A-Z0-9]{1,9}$` → `--project must be a project key such as FLT.`; `--as` missing → `--as is required: the email of a project Admin in wilco.`; `--size-field` not `^customfield_\d{1,10}$` → `--size-field must be a field id such as customfield_10016.`; `--site` with `--replay` → `Give either --site or --replay, not both.`; for a fetch `siteOf` and `credentialsFrom`; `createDb` and `assertApplicationRole` (its `RoleGuardError` message passes through), so a wrong role is refused before Jira is asked anything; then either fetch (`fetchProject` into `join(resolve(out ?? join(homedir(), '.wilco-import')), <KEY>-<UTC stamp YYYYMMDDTHHMMSSZ>-<first 8 hex of the run id>)`, so two runs in one second never share a folder, and the folder is printed on stdout before the fetch starts) or take the replay folder; `readRun`, refusing a replay whose `run.json` names another project (`The run folder holds <KEY>, not <KEY>.`); `begin`; `accountsOf` over every issue; `matchPeople`; `shape`; for each issue in key order `mapIssue` and `write`, adding `issue_changed_since_first_import` when an existing issue got new events, and skipping an issue whose `write` throws a PostgreSQL error of SQLSTATE class `22` or `23` (decision 26: `skipped_issue` `<key> (database refused: <sqlstate>)`, the run goes on); `finish('success')`; `renderReport`, written to `report-<UTC stamp YYYYMMDDTHHMMSSZ>-<8 hex of a fresh randomUUID>.md` (`wx`, `0600`) and printed. Any other failure after `begin` calls `finish('failed')` with the totals so far, then reports the error's message (an `ImportRefused`'s as it is; any other as `The import stopped: <name>. The project stays locked; run again with --replay <folder> to finish.`). A failure before `begin` that is not an `ImportRefused` answers `The import could not start (<name>[, <code>]). Nothing was written to wilco.` (decision 23). The run id is `randomUUID()` for a fetch and `run.json`'s for a replay. The database pool is destroyed on every path.

- [ ] **Step 1: Write the failing test**

```ts
// apps/api/test/import-jira.e2e-spec.ts
describe('import:jira against the fake Jira', () => {
  let f: Fleet;
  let jira: FakeJira;
  let out: string;
  beforeAll(async () => {
    f = await startFleet();
    await signInAs(f.app, 'tom@example.com', 'Tom R.');
    loopbackOnly();
    jira = await startFakeJira();
    out = await mkdtemp(join(tmpdir(), 'wilco-import-'));
  });
  afterAll(async () => {
    await jira.close();
    await f.app.close();
    await rm(out, { recursive: true, force: true });
  });
  const ENV = { NODE_ENV: 'test', DATABASE_URL: TEST_APP_URL, JIRA_EMAIL: FAKE_EMAIL, JIRA_API_TOKEN: FAKE_TOKEN };
  const run = async (args: string[], env: NodeJS.ProcessEnv = ENV) => {
    let stdout = '';
    let stderr = '';
    const code = await runImport(args, env, { out: (t) => (stdout += t), err: (t) => (stderr += t) });
    return { code, stdout, stderr };
  };
  const fetchArgs = () => ['--site', jira.url, '--project', 'FLT', '--as', 'anna@example.com', '--size-field', 'customfield_10016', '--out', out];
  const runFolders = async () => (await readdir(out)).filter((name) => name.startsWith('FLT-')).sort();

  it('imports every issue with its key, its times and its people, and moves the counter past them', async () => {
    const result = await run(fetchArgs());
    expect(result).toMatchObject({ code: 0, stderr: '' });
    expect(result.stdout).toContain('Issues written: 5. History rows written: 23. Issues skipped: 0. Placeholder people created: 3.');
    const issues = await rows(sql<{ number: number; title: string; created_via: string; created_at: Date; source: string; external_id: string; reporter: string; assignee: string | null }>`
      select i.number, i.title, i.created_via, i.created_at, i.source, i.external_id, r.name as reporter, a.name as assignee
      from issue i join "user" r on r.id = i.reporter_id left join "user" a on a.id = i.assignee_id order by i.number`);
    expect(issues.map((i) => [i.number, i.reporter, i.assignee])).toEqual([[1, 'Anna K.', null], [2, 'Piotr', 'Tom R.'], [3, 'Anna K.', 'Jan S.'], [5, 'Anna K.', null], [7, 'Anna K.', 'Tom R.']]);
    expect(issues.every((i) => i.created_via === 'import' && i.source === 'jira:127.0.0.1')).toBe(true);
    expect(issues[4]).toMatchObject({ title: 'Sync berth schedule from Harbour every 15 minutes', external_id: '10042', created_at: new Date('2026-03-02T09:14:05.123Z') });
    expect(await one(sql<{ n: number; locked: boolean }>`select next_issue_number as n, importing_since is not null as locked from project where key = 'FLT'`)).toEqual({ n: 8, locked: false });
  });

  it('shows the imported history through the history route, newest first, with the people and names Jira had', async () => {
    const page = historyPageSchema.parse((await client(f.app, f.anna).get('/issues/FLT-7/history').expect(200)).body);
    expect(page.items.map((e) => e.occurredAt)).toEqual([
      '2026-03-09T16:40:12.004Z', '2026-03-06T08:02:47.310Z', '2026-03-05T13:21:09.871Z', '2026-03-04T10:55:30.000Z',
      '2026-03-03T11:47:18.442Z', '2026-03-02T09:30:00.500Z', '2026-03-02T09:14:05.123Z',
    ]);
    expect(page.items.every((e) => e.via === 'import' && e.clientName === null)).toBe(true);
    expect(page.items.at(-1)).toMatchObject({ actor: { name: 'Anna K.' }, changes: [{ kind: 'created' }] });
    expect(page.items[0]).toMatchObject({
      actor: { name: 'Tom R.' },
      changes: [
        { kind: 'transitioned', field: 'status', oldId: f.status('In progress').id, newId: f.status('Done').id, oldDisplay: 'In progress', newDisplay: 'Done' },
        { kind: 'field_changed', field: 'resolution', oldId: null, newId: null, oldDisplay: null, newDisplay: 'Done' },
      ],
    });
    expect(page.items[1]?.changes).toEqual([{ kind: 'field_changed', field: 'assignee', oldId: expect.any(String), newId: expect.any(String), oldDisplay: 'Piotr', newDisplay: 'Tom R.' }]);
    const blocked = historyPageSchema.parse((await client(f.app, f.anna).get('/issues/FLT-3/history').expect(200)).body);
    expect(blocked.items[0]).toMatchObject({
      actor: { name: 'Jan S.' },
      changes: [
        { field: 'status', oldId: f.status('To do').id, newId: null, newDisplay: 'Blocked' },
        // A type item: the mapped side is a wilco type id, the unmapped side display text only (Review Focus 4).
        { kind: 'field_changed', field: 'type', oldId: f.type('Task').id, newId: null, oldDisplay: 'Task', newDisplay: 'Story' },
      ],
    });
  });

  it('writes the description as Markdown, and opens the project for new issues after the highest number', async () => {
    const issue = (await client(f.app, f.anna).get('/issues/FLT-7').expect(200)).body as { description: string; status: { name: string }; resolution: string | null };
    expect(issue.description.startsWith('## Why\n\nBerth times in Fleet are **often stale**')).toBe(true);
    expect(issue).toMatchObject({ status: { name: 'Done' }, resolution: null });
    expect((await createIssue(f, { title: 'After the import' })).key).toBe('FLT-8');
  });

  it('keeps every raw response and the report in the run folder, and nothing else', async () => {
    const [folder] = await runFolders();
    const files = (await readdir(join(out, folder ?? ''))).sort();
    expect(files).toEqual([
      'changelog-10001-0.json', 'changelog-10002-0.json', 'changelog-10003-0.json', 'changelog-10005-0.json', 'changelog-10042-0.json', 'changelog-10042-4.json',
      'fetched.json', expect.stringMatching(/^report-\d{8}T\d{6}Z-[0-9a-f]{8}\.md$/), 'run.json', 'search-0001.json', 'search-0002.json', 'search-0003.json',
    ]);
    const report = await readFile(join(out, folder ?? '', files.find((name) => name.startsWith('report-')) ?? ''), 'utf8');
    expect(report).toContain('| Sprint | 1 |');
    expect(report).toContain('| Rank | 1 |');
    expect(report).toContain('| status | Blocked | 2 |');
    expect(report).toContain('| type | Story | 2 |');
  });

  it('records the run in the audit log with counts only', async () => {
    expect((await auditRows('jira_imported')).at(-1)).toMatchObject({
      actor_id: f.anna.userId, via: 'import', outcome: 'success', target_id: f.fleet.id,
      // unmapped: issue fields (FLT-2 size 2, FLT-3 status and type, FLT-5 priority, FLT-7 resolution and size) and history values (FLT-3 Blocked and Story, FLT-5 Critical, FLT-7 resolution Done and size 3)
      details: { runId: expect.any(String), replay: false, issues: 5, events: 23, placeholders: 3, unmapped: 11 },
    });
  });

  it('writes nothing twice when it runs again', async () => {
    const before = { issues: await rows(sql`select id from issue order by id`), events: await eventRows() };
    await rows(sql`update issue set source = 'jira:127.0.0.1', external_id = 'wilco-8' where number = 8`); // FLT-8 above would block the re-run (decision 5)
    const result = await run(fetchArgs());
    expect(result).toMatchObject({ code: 0, stderr: '' });
    expect(result.stdout).toContain('Issues written: 0. History rows written: 0. Issues skipped: 0. Placeholder people created: 0.');
    expect(await rows(sql`select id from issue order by id`)).toEqual(before.issues);
    expect(await eventRows()).toEqual(before.events);
    expect(await one(sql<{ n: number }>`select next_issue_number as n from project where key = 'FLT'`)).toEqual({ n: 9 });
  });

  it('replays a run from its folder without asking Jira', async () => {
    const [folder] = await runFolders();
    const asked = jira.requests.length;
    // A leading `--`, as pnpm might pass it, is dropped (decision 1).
    const result = await run(['--', '--replay', join(out, folder ?? ''), '--project', 'FLT', '--as', 'anna@example.com'], { NODE_ENV: 'test', DATABASE_URL: TEST_APP_URL });
    expect(result).toMatchObject({ code: 0, stderr: '' });
    expect(result.stdout).toContain('Replayed from the run folder. Issues written: 0.');
    expect(jira.requests.length).toBe(asked);
  });

  it('skips an issue the database refuses, carries on, and opens the project again', async () => {
    // A history entry in the future breaks issue_event's occurred_at <= recorded_at (decision 26).
    const future = { id: '10009', key: 'FLT-9', fields: { ...FLEET.issues[0]?.fields, summary: 'From the future' } };
    const changelogs = { ...FLEET.changelogs, '10009': [{ id: '10901', author: null, created: '2099-01-01T00:00:00.000+0000', items: [{ field: 'summary', fieldtype: 'jira', fieldId: 'summary', from: null, fromString: 'a', to: null, toString: 'b' }] }] };
    const other = await startFakeJira({ fixture: { issues: [...FLEET.issues, future], changelogs } });
    try {
      const result = await run(['--site', other.url, '--project', 'FLT', '--as', 'anna@example.com', '--out', out]);
      expect(result).toMatchObject({ code: 0, stderr: '' });
      expect(result.stdout).toContain('Issues written: 0. History rows written: 0. Issues skipped: 1.');
      expect(result.stdout).toContain('FLT-9 (database refused: 23514)');
      expect(await rows(sql`select 1 from issue where number = 9`)).toEqual([]);
      expect(await one(sql<{ locked: boolean }>`select importing_since is not null as locked from project where key = 'FLT'`)).toEqual({ locked: false });
    } finally {
      await other.close();
    }
  });

  it('refuses a token on the command line', async () => {
    const result = await run([...fetchArgs(), '--token', FAKE_TOKEN]);
    expect(result.code).toBe(1);
    expect(result.stderr).toMatch(/Unknown option '--token'/);
    expect(result.stderr).not.toContain(FAKE_TOKEN);
  });

  it('never repeats a stray argument, which may be the token', async () => {
    const result = await run([...fetchArgs(), FAKE_TOKEN]);
    expect(result).toMatchObject({ code: 1, stderr: 'This command takes no positional arguments; give every value with its option.\n' });
  });
});
```

The re-run test turns FLT-8 into an imported-looking row with the migration role, because decision 5 refuses a project holding issues made in wilco; the next file (Task 9) covers that refusal itself.

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test:e2e import-jira`
Expected: FAIL: cannot find module `../src/import/run-import.js`.

- [ ] **Step 3: Implement**

`run-import.ts` in the order of the Interfaces; `import-cli.ts` exactly; in `apps/api/package.json` the script `"import:jira": "nest build && node dist/import/import-cli.js"` after `migrate`; in `.gitignore` the line `.wilco-import/` and in `.dockerignore` the line `**/.wilco-import`, with no comment needed beyond the files' style.

Edge cases this task pins: the whole command end to end, history read back through the route with `historyPageSchema`, a display-only status or type never resolved as an id, the counter, a re-run, a replay with no network and no Jira variables, an issue the database refuses skipped with the lock cleared, a token as a flag or as a stray argument.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api build && pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass. Then run the command once by hand against the fake, as Task 10 Step 3 describes, and read the report an operator sees.

Browser check: no UI. The imported issues can be opened on the dev stack after a manual run against the fake; that is part of Task 10's README walk-through.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/import/run-import.ts`, `apps/api/src/import/import-cli.ts`, `apps/api/package.json`, `.gitignore`, `.dockerignore`, `apps/api/test/import-jira.e2e-spec.ts`. Suggested message: `feat(api): the import:jira command`.

---

### Task 9: Security of the command

**Files:**
- Create: `apps/api/test/import-security.e2e-spec.ts`
- Modify: only what the tests show is missing in `run-import.ts` or `jira-site.ts`.

**Interfaces:**
- Consumes: `runImport`, the fake Jira, decisions 2, 3, 4, 22, 23; the built `dist/import/import-cli.js` and `main.e2e-spec.ts`'s `assertBuildIsCurrent` pattern.
- Produces: no new code unless a test fails.

- [ ] **Step 1: Write the test**

```ts
// apps/api/test/import-security.e2e-spec.ts
const CLI = fileURLToPath(new URL('../dist/import/import-cli.js', import.meta.url));
const BASIC = Buffer.from(`${FAKE_EMAIL}:${FAKE_TOKEN}`).toString('base64');
const SECRETS = [FAKE_TOKEN, BASIC, FAKE_EMAIL];

describe('the import command refuses and keeps secrets', () => {
  let f: Fleet;
  let out: string;
  beforeAll(async () => {
    loopbackOnly();
    f = await startFleet();
    out = await mkdtemp(join(tmpdir(), 'wilco-import-sec-'));
  });
  afterAll(async () => {
    await f.app.close();
    await rm(out, { recursive: true, force: true });
  });
  const ENV = { NODE_ENV: 'test', DATABASE_URL: TEST_APP_URL, JIRA_EMAIL: FAKE_EMAIL, JIRA_API_TOKEN: FAKE_TOKEN };
  const run = async (args: string[], env: NodeJS.ProcessEnv = ENV) => {
    let stdout = '';
    let stderr = '';
    const code = await runImport(args, env, { out: (t) => (stdout += t), err: (t) => (stderr += t) });
    return { code, stdout, stderr };
  };
  const base = (site: string) => ['--site', site, '--project', 'FLT', '--as', 'anna@example.com', '--out', out];
  // Every file under the run folders, as text.
  const stored = async () => {
    const texts: string[] = [];
    for (const name of await readdir(out, { recursive: true })) {
      const path = join(out, name);
      if ((await stat(path)).isFile()) texts.push(await readFile(path, 'utf8'));
    }
    return texts.join('\n');
  };
  const nothingWritten = async () => {
    expect(await rows(sql`select 1 from issue`)).toEqual([]);
    expect(await auditRows('jira_imported')).toEqual([]);
    expect(await one(sql<{ locked: boolean }>`select importing_since is not null as locked from project where key = 'FLT'`)).toEqual({ locked: false });
  };

  it.each<[string, string[], NodeJS.ProcessEnv, string]>([
    // A site that must never be reached is .invalid, so a regressed refusal fails on DNS (and on loopbackOnly) instead of reaching a host.
    ['no site and no replay', ['--project', 'FLT', '--as', 'anna@example.com'], ENV, '--site is required'],
    ['plain http to a real host', base('http://jira.example.invalid'), ENV, '--site must use https'],
    ['a site with credentials', base('https://anna:hunter2@jira.example.invalid'), ENV, '--site must be the bare address'],
    ['a site with a path', base('https://jira.example.invalid/jira'), ENV, '--site must be the bare address'],
    ['no token in the environment', base('https://jira.example.invalid'), { ...ENV, JIRA_API_TOKEN: undefined }, 'JIRA_API_TOKEN is required'],
    ['no email in the environment', base('https://jira.example.invalid'), { ...ENV, JIRA_EMAIL: undefined }, 'JIRA_EMAIL is required'],
    ['production', base('https://jira.example.invalid'), { ...ENV, NODE_ENV: 'production' }, 'development instance only'],
    ['NODE_ENV unset', base('https://jira.example.invalid'), { ...ENV, NODE_ENV: undefined }, 'development instance only'],
    ['the migration role set beside it', base('https://jira.example.invalid'), { ...ENV, MIGRATION_DATABASE_URL: TEST_MIGRATION_URL }, 'MIGRATION_DATABASE_URL must not be set'],
    ['no database', base('https://jira.example.invalid'), { ...ENV, DATABASE_URL: undefined }, 'DATABASE_URL is required'],
    ['a project key that is not one', ['--site', 'https://jira.example.invalid', '--project', 'FLT" OR 1=1', '--as', 'anna@example.com'], ENV, '--project must be a project key'],
    ['a size field that is not a field id', [...base('https://jira.example.invalid'), '--size-field', 'summary,reporter'], ENV, '--size-field must be a field id'],
    ['a stray argument, which may be the token', [...base('https://jira.example.invalid'), FAKE_TOKEN], ENV, 'takes no positional arguments'],
    ['site and replay together', [...base('https://jira.example.invalid'), '--replay', out], ENV, 'either --site or --replay'],
  ])('refuses to run with %s, and contacts nothing', async (_name, args, env, message) => {
    const result = await run(args, env);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain(message);
    expect(result.stderr.trim().split('\n')).toHaveLength(1);
    for (const secret of [...SECRETS, 'hunter2']) expect(result.stderr + result.stdout).not.toContain(secret);
    await nothingWritten();
  });

  it('refuses the migration role as DATABASE_URL, before writing anything', async () => {
    const jira = await startFakeJira();
    try {
      const result = await run(base(jira.url), { ...ENV, DATABASE_URL: TEST_MIGRATION_URL });
      expect(result).toMatchObject({ code: 1 });
      expect(result.stderr).toContain('DATABASE_URL must use the application role');
      await nothingWritten();
    } finally {
      await jira.close();
    }
  });

  it('refuses to follow a redirect', async () => {
    const elsewhere = await startFakeJira();
    const jira = await startFakeJira({ redirectMyselfTo: `${elsewhere.url}/rest/api/3/myself` });
    try {
      const result = await run(base(jira.url));
      expect(result.code).toBe(1);
      expect(result.stderr).toContain('Could not read GET /rest/api/3/myself from Jira');
      expect(elsewhere.requests).toEqual([]);
      await nothingWritten();
    } finally {
      await jira.close();
      await elsewhere.close();
    }
  });

  it.each<[string, FakeJiraOptions, NodeJS.ProcessEnv, string]>([
    ['a 401', {}, { ...ENV, JIRA_API_TOKEN: 'fake-jira-token-wrong-0000000000' }, 'Jira refused the credentials (401) on GET /rest/api/3/myself'],
    ['a 429', { fail: { path: /changelog/, status: 429, headers: { 'retry-after': '30', 'ratelimit-reason': 'jira-quota-tenant-based' } } }, ENV, '(Retry-After 30, jira-quota-tenant-based)'],
    ['a 503', { fail: { path: /search\/jql/, status: 503 } }, ENV, 'Jira answered 503 on GET /rest/api/3/search/jql?'],
  ])('stops on %s, writes nothing to wilco, and never shows a secret', async (_name, options, env, message) => {
    const jira = await startFakeJira(options);
    try {
      const result = await run(base(jira.url), env);
      expect(result.code).toBe(1);
      expect(result.stderr).toContain(message);
      const everything = result.stdout + result.stderr + (await stored());
      // What this run actually sent, not only the fixture's pair: the 401 row sends another token.
      const sent = [env.JIRA_API_TOKEN ?? '', env.JIRA_EMAIL ?? '', Buffer.from(`${env.JIRA_EMAIL}:${env.JIRA_API_TOKEN}`).toString('base64')];
      for (const secret of [...SECRETS, ...sent]) expect(everything).not.toContain(secret);
      await nothingWritten();
    } finally {
      await jira.close();
    }
  });

  it('runs as the built script and refuses without a site, in one line', async () => {
    assertBuildIsCurrent(CLI);
    const child = spawnSync(process.execPath, [CLI, '--project', 'FLT', '--as', 'anna@example.com'], {
      env: { PATH: process.env.PATH ?? '', NODE_ENV: 'test', DATABASE_URL: TEST_APP_URL, JIRA_EMAIL: FAKE_EMAIL, JIRA_API_TOKEN: FAKE_TOKEN },
      encoding: 'utf8',
    });
    expect(child.status).toBe(1);
    expect(child.stderr.trim().split('\n')).toEqual([expect.stringContaining('--site is required')]);
    expect(child.stdout + child.stderr).not.toContain(FAKE_TOKEN);
  });

  it('never prints, stores or records the token, the header or the email on a run that succeeds', async () => {
    const jira = await startFakeJira();
    try {
      const result = await run(base(jira.url));
      expect(result.code).toBe(0);
      const database = (await rows(sql<{ text: string }>`
        select coalesce(string_agg(t::text, ' '), '') as text from (
          select row_to_json(a)::text as t from audit_log a union all select row_to_json(e)::text from issue_event e
          union all select row_to_json(i)::text from issue i union all select row_to_json(u)::text from "user" u where email like '%@placeholder.invalid'
        ) rows`))[0]?.text ?? '';
      const everything = result.stdout + result.stderr + (await stored()) + database;
      for (const secret of SECRETS) expect(everything).not.toContain(secret);
      // Jira sends Jan's address; the raw files blank it (decision 4), and the output, the reports and the database never had it.
      expect(everything).not.toContain('jan@example.org');
    } finally {
      await jira.close();
    }
  });
});
```

`assertBuildIsCurrent(path)` is `main.e2e-spec.ts`'s check, moved to `test/support/build.ts` with the built file as its argument; `main.e2e-spec.ts` calls it with `MAIN`. The success test runs last on purpose: it is the one that writes.

- [ ] **Step 2: Run it**

Run: `pnpm --filter @wilco/api build && pnpm --filter @wilco/api test:e2e import-security`
Expected: PASS when Tasks 3 and 8 hold their decisions. A test that fails names a gap: fix it in `run-import.ts` or `jira-site.ts` (never by loosening the test), and keep the failing output for the report as this task's RED. If every test passes at once, prove the scan can fail: temporarily write the token into `run.json`, see `never prints, stores or records…` fail, and remove it.

- [ ] **Step 3: Run the tests**

Run: `pnpm --filter @wilco/api build && pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass, `main.e2e-spec.ts` with the moved helper included.

Browser check: no UI.

- [ ] **Step 4: Checkpoint**

Files: `apps/api/test/import-security.e2e-spec.ts`, `apps/api/test/support/build.ts`, `apps/api/test/main.e2e-spec.ts`, and any fix. Suggested message: `test(api): the import command's refusals, and no secret anywhere`.

---

### Task 10: README and spec

**Files:**
- Modify: `README.md`, `docs/superpowers/specs/2026-11-19-wilco-design.md`

**Interfaces:**
- Consumes: decisions 1 to 25 as built.
- Produces: README section `## Trial import from Jira` after "Develop" (whose last subsection is "End-to-end test") and before "Settings": the README has no section on migrations (Task 0), and the spec edits below. Every paragraph one line.

- [ ] **Step 1: Write the README section**

What it says, in this order: what the trial is for (spec section 13) and that it runs on a development instance only (`NODE_ENV=development` or `test`, nothing else), with a first run advised on a throw-away database, because matching by display name can attribute history to the wrong person and history cannot be corrected; prepare a wilco project with the Jira project's key from the software template, empty or holding only imported issues; the people who should be matched sign in once first, because matching is by display name; the environment (`DATABASE_URL` as the application role, `JIRA_EMAIL`, `JIRA_API_TOKEN` read with `read -rs JIRA_API_TOKEN` and exported, never written into a file or the shell history, and a classic unscoped token only, facts §1); the command `NODE_ENV=development pnpm --filter @wilco/api import:jira -- --site https://your-site.atlassian.net --project FLT --as anna@example.com --size-field customfield_10016`, run in a plain terminal and not inside an agent session, because the report it prints names people from Jira; how to find the size field's id (Jira's field list, by name "Story point estimate" or "Story Points"); what the run folder holds, where it is (`~/.wilco-import/<KEY>-<stamp>-<hex>/` by default; a relative `--out` or `--replay` resolves against `apps/api`, because pnpm runs the script there, so give absolute paths), that it contains people's names and avatar addresses from Jira (emails blanked) and must stay out of the repository, git and any build context, and be deleted after the trial; `--replay <folder>` after changing the mapping on a fresh database; what a stop on 401 or 429 means and that nothing was written; that an issue the database refuses is skipped and named in the report while the run goes on; that any other failure leaves the project locked until a replay finishes it, and, when a replay keeps failing, that the lock is cleared as the migration role with `update project set importing_since = null where key = 'FLT';`; that placeholders are disabled people without a role, seen only in imported history and as imported assignees, and that they can be renamed but never deleted, because history refers to them; and where the findings go (`docs/release/import-trial-findings.md`, numbers only). No value for `JIRA_API_TOKEN` appears anywhere in the README.

- [ ] **Step 2: Edit the spec**

- Section 13: one line after the phase 1 bullet: "Built in milestone 4 as `import:jira`: fetch into a run folder of raw files first, then import from it (`--replay` repeats the import without Jira); fields with no home in wilco are counted, not written, until the trial's findings are read (`docs/release/import-trial-findings.md`)."
- Section 7 rules: after the `source`/`external_id` bullet: "Imported rows use `source = 'jira:<site host>'`; `external_id` is Jira's issue id, `<issueId>:created`, or `<historyId>:<item index>`. A project being imported has `importing_since` set and takes no new issues."
- Section 8, `audit_log`: add `jira_imported` to the actions as built, with counts only.
- Section 17, milestone 4: append "Built: see the milestone 4 plan; the findings decide whether `issue_event` changes before milestone 7."
- Section 19: "The import command's name, flags and storage. Settled in milestone 4: `import:jira` with `--site`, `--project`, `--as`, `--size-field`, `--out`, `--replay`; the token from `JIRA_API_TOKEN` only; raw responses as files in a run folder outside the repository (`~/.wilco-import` by default)."

- [ ] **Step 3: Check**

Run: `pnpm run format:check && pnpm --filter @wilco/api test config`
Expected: pass; `knows every example secret of the repository` still passes (the README holds no token value).

Follow the README section once as written against the fake Jira on the dev stack: create Fleet (FLT) from the software template on the dev instance, start the fake from the repository root with `node --input-type=module -e "const { startFakeJira } = await import('./apps/api/test/support/fake-jira.ts'); const jira = await startFakeJira(); console.log(jira.url)"` (Node 24 strips the types; the file uses erasable syntax only) and leave it running, run the command with the fake's values given inline on the command line (`NODE_ENV=development JIRA_EMAIL=jira.admin@example.org JIRA_API_TOKEN=fake-jira-token-0000000000000000 pnpm …`, never exported into the shell), `--site` set to the `http://127.0.0.1:<port>` address the fake printed and nothing else, and an absolute `--out` in a temporary folder, read the report, open FLT-7 in the browser and see its activity worded `imported`. Delete the run folder afterwards. Browser check: the issue page of an imported issue at 1280 px in light and dark; no new UI is built.

- [ ] **Step 4: Checkpoint**

Files: `README.md`, `docs/superpowers/specs/2026-11-19-wilco-design.md`. Suggested message: `docs: the trial import in the README and the spec`.

---

### Task 11: As built and the findings template (controller)

After the last task and the whole-branch review, the controller does two things.

**Files:**
- Create: `docs/release/import-trial-findings.md`
- Modify: this plan (the "As built" section)

- [ ] **Step 1: Write the findings template**

`docs/release/import-trial-findings.md`, numbers and field names only, never a name, key, summary, site or email from the adopter's Jira. Its sections, each with an empty table or a blank line to fill:

1. **Run.** Date, wilco commit, number of issues, history items, history rows written, placeholders, run time, pages fetched, whether any 429 was met (and `RateLimit-Reason`).
2. **Fields.** The report's "Fields" table copied as numbers: mapped and unmapped per status, resolution, type, priority, size, person.
3. **Values that could not be mapped.** Kinds only (for example "3 status names", "story points 1 to 13 in 6 values"), not the values when they are the adopter's words.
4. **No home in `issue_event`.** Each Jira field name that Jira itself defines (Sprint, Rank, Link, Attachment, parent, …) with its item count; custom fields as "N custom fields, M items".
5. **What looked wrong in `issue_event`.** One row per observation of decision 19 with its count and a verdict column; one row names explicitly that app accounts (automation) were written as `actor_kind = 'user'` placeholders, with their count, so the owner can decide whether they belong to `automation`. The verdict column: "fine as is", "needs a column", "needs a kind", "needs a field key", "needs the fallback (frozen original history)".
6. **The open questions of facts §10.** One line each: what the trial showed.
7. **Verdict.** One of: the provisional columns are enough; they need the listed changes (each a proposed migration line); field-by-field mapping fails and the fallback of spec section 13 applies. Signed off by the owner with a date.

- [ ] **Step 2: Append "As built"**

In the form of M3's: "Departures and rulings" (where the code departs from this plan or settled what it left open, from the ledger and the task reports, the plan above not rewritten) and "Carried forward". It records at least: the owner's rulings on decisions 5 (import into an existing project), 7 (only creates blocked), 12 (fields with no home not written: the departure from spec section 13), 14 (no story points conversion), 15 (parents skipped) and 17 (placeholders without a role, absent from the people screen), and the departure of decision 4 (`/myself` not stored); whether `redirect: 'error'` and `parseArgs` strict behaved as Task 9 and Task 8 pinned; whether `assertBuildIsCurrent` moved cleanly; any test seen failing only intermittently. Carried forward at least: resuming and retrying on 429 (phase 3), comments, worklogs, attachments, links and parents (phase 3), user matching beyond display names (phase 3), key aliases (phase 3), whatever the findings template's verdict asks of `issue_event` (before milestone 7), deleting the run folders after the trial, the report's People table listing matched accounts too (check log), and for the M7 plan: refusing to retire a status or type, or archive a project, while `importing_since` is set, and keeping `importing_since` in its `project` grant list (decision 7).

Edge cases: none (a record). Browser check: no UI.

Suggested message: `docs: record milestone 4 as built, and the trial findings template`.

---

## Done for this milestone

- `pnpm run ci` exits 0 with the new unit and e2e files.
- Against the fake Jira, `import:jira` imports FLT's five issues with 23 history rows, keys FLT-1, 2, 3, 5 and 7, the counter at 8, three disabled placeholders, the run in `audit_log` with counts only, and a report naming every unmapped value and every field with no home; a second run and a replay write nothing.
- Imported history reads through `GET /api/v1/issues/FLT-7/history` with the original times, the people Jira had, `via` `import`, and display text where nothing could be mapped; the issue page shows it worded `imported`.
- The command refuses without an explicit site, over plain http to anything but localhost, with a token flag, with the migration role, with `NODE_ENV` anything but `development` or `test` (unset included), with a stray argument, and on a redirect; it stops on 401, 429 and 5xx with nothing written to wilco; the token, the header and the email appear in no output, file or row.
- A project being imported refuses new issues over REST and MCP; edits go through.
- Only `src/issues/` writes the issue tables (`write-path.spec.ts`).
- The README walk-through was followed against the fake Jira, and `docs/release/import-trial-findings.md` waits for the owner's real run.

## Not in this milestone

From spec section 13, phase 3: attachments, comments, worklogs, links, parents, resuming, retrying on 429 and 5xx, `changelog/bulkfetch`, scoped tokens through the API gateway, user matching beyond display names (account email, a mapping file), key aliases, importing several projects, creating the wilco project from Jira's configuration, a screen for the import. Also not here: converting story points to sizes (decision 14), writing changelog items of fields wilco has no home for (decision 12), mention links to wilco users in converted descriptions (phase 2), `rowspan` in tables (decision 20), a guard against two runs at once (decision 7).

## As built

Tasks 0 to 10 are on `feat/m4-import` (bdec67b, f58e0a6): API unit 657, API e2e 895 in 42 files, contracts 30; the command was run by hand against the fake Jira only. The real Jira was never contacted and the browser check does not apply (no UI).

### Departures and rulings

Decisions 5, 7, 12, 14, 15 and 17 stand as planned (import into an existing project only through create, only creates blocked while importing, fields with no home not written, no story points conversion, parents skipped, placeholders without a role and absent from the people screen). Decision 4's `/myself` is not stored. Decision 1 was wrong about `pnpm run import:jira --`: pnpm 12.4.1 passes the `--` through, and `runImport` drops one leading `--`. An error from `mapIssue` skips the issue and names only the error type; other failures record `failed` and keep the project locked, and a replay finishes it. Limits count title and label characters in code points and the 50 MB body cap in bytes. The findings template is `docs/release/import-trial-findings.md`.

### Carried forward

Resuming and retrying on 429, comments, worklogs, attachments, links and parents, user matching beyond display names and key aliases (phase 3). The findings verdict decides whether `issue_event` changes before anything else builds on it. Delete the run folders after the trial. The report's People table should list matched accounts too. Whether `begin` refuses an archived project waits for milestone 7. For the milestone 7 merge: renumber `0007_project_importing` if M7 lands first, keep `importing_since` in its `project` column-grant list, and refuse retiring a status or type or archiving a project while `importing_since` is set. Limiting name matches to people bound in the organisation changes decision 16: the owner's call. One unexplained flake: a 500 on `GET /projects/FLT` in the shared `startFleet` fixture under load from parallel workflows.

## Check log

Two checks (engineering, safety) were applied on 2026-11-21 against the code at `feab6b8`; each finding was verified against the code, the M7 plan or Node 24 first.

Accepted and folded into the plan: the 0007 clash with M7 (decision 7, Task 0, Task 1: named column grant on `importing_since`, renumbering, `retired_at`/`archived_at` once M7 lands; PostgreSQL's table-level REVOKE also drops column grants, so M7's list must carry the column); the run folder inside the checkout and the Docker context (decisions 2, 4: `~/.wilco-import` by default, `.dockerignore`, README); hostile issue ids and keys (decision 22, Task 3 schemas and test); `parseArgs` quoting a positional value, verified on Node 24, and its three-line ambiguous-value message (decision 23, Tasks 8 and 9); the 401 row scanning the token actually sent (Task 9); the resolution invariant (decision 13, fallback to a plain done status, Task 4); NUL and lone surrogates, code-point cuts (decision 13, Task 4); ADF table cells, emphasis next to spaces, merged runs, backtick fences, line-start escapes, depth cap, invalid dates, the missing nodes and marks (decision 20, Task 2); the `issuetype` item (fixture FLT-3, Tasks 4 and 8, counts now 23 rows and 11 unmapped); the unknown account for an issue without reporter or creator, renamed to `wilco:missing-author` so Jira's own `unknown` is not merged into it, and name precedence (decision 16); paging that does not move on, with a cap (decision 22, Task 3); raw text instead of `JSON.stringify` and blanked emails (decision 4, a second small departure); creator before reporter for the created row (decision 11); an issue the database refuses skipped instead of locking the project, limited to SQLSTATE classes 22 and 23 so a lost connection still stops the run, and `begin` refusing issues of another source (decisions 5, 26, Tasks 7 and 8); the `NODE_ENV` allow list (decision 23, Task 9); `.invalid` sites and the loopback-only `fetch` in tests (Global Constraints); and the minors: FLT-1's empty changelog key, the missing-token page test, `--size-field` validation, the message for other errors before `begin`, unique report names, `JiraItem` keys nullish, null labels, the 51-character label inside the first 20, the sign-in test's real guard, the full list of test imports, a regex instead of `toWellFormed()` (the API targets ES2023), digits-only date timestamps, the success test last in Task 9's listing, the README's real neighbour, the lock-clearing SQL, a fixture scan, inline fake credentials in the manual run, control characters in report cells, the 50 MB body cap, app accounts named in the findings template, placeholders that cannot be deleted.

Rejected or deferred, with the reason:

- Exporting `json` from `issue.service.ts` loading the Nest service graph (engineering, optional): kept. Importing the module loads decorators and classes but boots nothing; a one-off command's start-up time is not worth a new module.
- Listing matched accounts in the report's People table (safety M3): deferred to Carried forward. It needs a finding that carries a name per match and changes the report's fixed contract; the README now advises a first run on a throw-away database, and a matched person's history shows under their wilco name on the issue page, where a wrong match is visible.
- Editing the M7 plan (engineering blocker, second half; safety M8): not done here, because this check applies to the M4 plan only. Decision 7 and Task 0 make the controller add `importing_since` to M7's decision 34 grant list before M7 is dispatched; M7 refusing to retire statuses or types or archive a project while `importing_since` is set is in Carried forward for that plan.
- Safety I7 "catch every per-issue failure": narrowed to SQLSTATE classes 22 and 23. Skipping on any error would record a lost connection or a bug as skipped issues and clear the lock over a partial import.
