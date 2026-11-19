# wilco Milestone 1 (Skeleton) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A clean machine runs `docker compose up` and gets the wilco shell in the browser, served by the API, with the database migrated by a separate role and a CI script that proves it.

**Architecture:** A pnpm workspace with three packages: `packages/contracts` (zod schemas), `apps/api` (NestJS 12, ESM) and `apps/web` (Angular 22). PostgreSQL 18 has two roles: a migration role that owns the tables and an application role the running API connects as. One container image holds the API, the built web app and the migration command.

**Tech Stack:** Node 24, pnpm 12, TypeScript 6.0, NestJS 12, Angular 22, Tailwind CSS 4, Kysely 0.29 on pg 8, kysely-codegen, zod 4, Vitest, Docker Compose.

**Spec:** `docs/superpowers/specs/2026-11-19-wilco-design.md` (sections 6, 7, 11, 14, 15 and milestone 1 in section 17). Mockups: `docs/design/beacon/`.

This plan covers milestone 1 only. Milestones 2 to 7 each get their own plan when they start.

**Licence:** the owner postponed the licence decision on 2026-11-19. Until it is made there is no `LICENSE` file and no `license` field in any `package.json` (every package is `"private": true`), and the README says the licence is not chosen yet.

## Global Constraints

- **Commits.** The owner authorised commits for this plan on 2026-11-19. At each checkpoint, commit the listed files on the current branch with the suggested message. No `Co-Authored-By` lines and no mention of AI in commit messages. Never push, never merge, never commit on `main`.
- Never hard-wrap prose in any file (README, comments, messages). One paragraph is one line.
- Nothing from a real company goes into the repository: no names, keys, data or branding. Examples use the invented project "Fleet" (FLT) and `example.com`.
- Node `>=24.15.0` (Angular CLI 22.3 refuses older 24.x). `.nvmrc` holds `24`. In this environment the shell's PATH still points at an older Node, so start every shell command that runs `node`, `pnpm` or `ng` with `source ~/.nvm/nvm.sh && nvm use 24 >/dev/null &&` and confirm once with `node -v`.
- pnpm `12.4.1`, set in the root `packageManager` field. Plain pnpm workspaces, no Turborepo, no Nx. pnpm 12 refuses dependency build scripts that are not approved, so `pnpm-workspace.yaml` lists the ones this workspace needs under `allowBuilds`. pnpm may also add `minimumReleaseAgeExclude` entries for very recent releases; those are expected and are kept.
- Every task leaves the tree formatted: run `pnpm exec prettier --write` on the files it created or generated before its checkpoint, and delete configuration files a scaffold leaves inside an app folder that shadow the root ones (`.prettierrc`, `.editorconfig`, `.gitignore`, `.gitattributes`, `.vscode`, `README.md`, `AGENTS.md`).
- TypeScript `6.0.3` in every package (Angular 22 requires `>=6.0 <6.1`; the npm `latest` tag is 7.x and must not be used). `strict`, `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes` are on everywhere.
- Exact pins, no `^` or `~`: `@angular/*` 22.3.0, `@angular/localize` 22.3.0, `@nestjs/common`, `core`, `platform-express`, `testing` 12.5.1, `@nestjs/cli` 12.0.13, `@nestjs/serve-static` 12.1.1, `kysely` 0.29.9, `pg` 8.23.1, `kysely-codegen` 0.20.0, `zod` 4.6.7, `tailwindcss` and `@tailwindcss/postcss` 4.3.5, `vitest` 5.1.1, `prettier` 3.10.1, `eslint` 10.15.0, `angular-eslint` 22.8.0, `typescript-eslint` 8.73.0, `@fontsource-variable/instrument-sans`, `big-shoulders` and `martian-mono` 5.3.0. Also pinned: `vite` 8.3.8, `@vitest/coverage-v8` 5.1.1, `jsdom` 31.0.1, `@eslint/js` 10.0.1, `@angular-eslint/builder` 22.8.0. Any other dependency a scaffold or `ng add` brings in is pinned to the exact version the first install resolves. If a pinned version does not install or its peers clash, stop and report instead of loosening the pin.
- Install only what this milestone uses. Better Auth, CASL, the MCP SDK, TanStack Query, pg-boss, Tiptap and Playwright arrive with their own milestones.
- The API is ESM (`"type": "module"`, relative imports end in `.js`), as the NestJS 12 scaffold generates it.
- The running API connects only as the application role. The migration role's credentials are used only by the migrate command and by tests.
- All times in the database are `timestamptz`. Primary keys default to `uuidv7()`.
- Every user-facing string in the web app is wrapped for translation (`i18n` attribute or `$localize`). English is the only language.
- Colours come only from the tokens in `apps/web/src/styles/tokens.css`. No colour literals in components.
- Package names: `@wilco/contracts`, `@wilco/api`, `@wilco/web`. No `license` field and no `LICENSE` file yet (see Licence above).
- Local ports: API 3000, web dev server 4200, PostgreSQL published on host port 54320.

## Review Focus

Each line names a condition the spec implies and the task whose tests pin it.

1. The process starts with a missing or malformed setting. It must exit non-zero and name every bad variable, not only the first. (Task 2)
2. `DATABASE_URL` points at the migration role by mistake. The append-only guarantee would silently be void, so the API must refuse to start. (Task 4)
3. The database goes away while the API runs. `/healthz` stays 200, `/readyz` turns 503 and returns to 200 without a restart. (Task 4)
4. The migrate command runs twice, or two copies run at once. Each migration is applied once and both runs exit 0. (Task 3)
5. A person reloads the browser on a deep link, or calls an unknown API path. The first gets the app, the second gets a JSON 404, never the app's HTML. (Task 7)

## File Structure

```
.nvmrc  .gitignore  .editorconfig  .prettierrc  .prettierignore
package.json  pnpm-workspace.yaml  tsconfig.base.json
README.md
Dockerfile  docker-compose.yml  .dockerignore
docker/postgres/init.sql          creates the two roles and two databases
scripts/ci.sh                     the whole CI run, same locally and on GitHub
scripts/smoke.sh                  builds and starts compose, checks it answers
scripts/tokens.test.mjs           tokens.css matches the mockups
.github/workflows/ci.yml
packages/contracts/
  src/health.ts                   readinessSchema
  src/index.ts
apps/api/
  src/main.ts                     start-up: config, guard, logger, prefix
  src/app.module.ts
  src/config/config.ts            loadConfig, ConfigError, CONFIG token
  src/health/health.controller.ts /healthz and /readyz
  src/health/readiness.service.ts
  src/db/db.module.ts             KYSELY token, Kysely on the application role
  src/db/db.types.ts              generated by kysely-codegen, committed
  src/db/role-guard.ts            assertApplicationRole
  src/db/create-db.ts             createDb: Kysely on a pg pool that survives dropped connections
  src/db/migrate.ts               migrateToLatest, migrationNames
  src/db/migrations/index.ts      the ordered list of migrations
  src/db/migrations/0001_baseline.ts
  src/migrate-cli.ts              entry point of the migrate command
  src/web/static-web.module.ts    serves the built web app when WEB_DIST is set
  src/web/reserved-not-found.module.ts  JSON 404 for unknown paths under /api and /mcp
  test/support/db.ts              test database helpers
  test/*.e2e-spec.ts
apps/web/
  src/styles.css                  Tailwind, fonts, base styles
  src/styles/tokens.css           Beacon tokens, light and dark
  src/app/theme/theme.service.ts
  src/app/shell/top-bar.ts (+ .html, .spec.ts)
  src/app/status/readiness.client.ts
  src/app/status/status-page.ts (+ .html, .spec.ts)
  proxy.conf.json
```

---

### Task 1: Workspace and the contracts package

**Files:**
- Create: `.nvmrc`, `.gitignore`, `.editorconfig`, `.prettierrc`, `.prettierignore`, `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`
- Create: `packages/contracts/package.json`, `packages/contracts/tsconfig.json`, `packages/contracts/vitest.config.ts`, `packages/contracts/src/health.ts`, `packages/contracts/src/index.ts`
- Test: `packages/contracts/src/health.spec.ts`

**Interfaces:**
- Produces: `readinessSchema` and `type Readiness = { status: 'ready' | 'not_ready'; database: 'up' | 'down'; migrations: 'current' | 'pending' | 'unknown' }`, exported from `@wilco/contracts`. The package builds to `dist/` as ESM with declarations (`tsc`), and its `exports` field points at `dist/index.js`.
- Produces root scripts that later tasks extend: `build` (`pnpm -r run build`), `test` (`pnpm -r run test`), `lint` (`pnpm -r run lint`), `typecheck` (`pnpm -r run typecheck`), `format:check` (`prettier --check .`).

- [ ] **Step 1: Switch to a supported Node**

Run: `nvm install 24 && nvm use 24 && node -v`
Expected: `v24.15.0` or higher. The machine currently has 24.11.1, which Angular CLI 22.3 rejects.

- [ ] **Step 2: Create the root files**

`.nvmrc` contains `24`. `pnpm-workspace.yaml` lists `apps/*` and `packages/*` and has `allowBuilds` set to `true` for `esbuild`, `lmdb`, `@parcel/watcher` and `msgpackr-extract`. Root `package.json` is private, has `"packageManager": "pnpm@12.4.1"`, `"engines": { "node": ">=24.15.0" }` and the scripts above, with `typescript` 6.0.3 and `prettier` 3.10.1 as dev dependencies. `tsconfig.base.json` sets `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `skipLibCheck`, `isolatedModules`, `target` ES2023, and nothing about modules, because the three packages differ there. `.prettierrc`: single quotes, print width 100, and an override that parses `*.html` with the `angular` parser. `.prettierignore` covers `dist`, `node_modules`, `.angular`, `pnpm-lock.yaml`, `docs`, `apps/api/src/db/db.types.ts`. `.gitignore` covers `node_modules`, `dist`, `.angular`, `.env`, `pb.html`.

- [ ] **Step 3: Write the failing test**

```ts
// packages/contracts/src/health.spec.ts
import { describe, expect, it } from 'vitest';
import { readinessSchema } from './index.js';

describe('readinessSchema', () => {
  it('accepts a ready answer', () => {
    const value = { status: 'ready', database: 'up', migrations: 'current' };
    expect(readinessSchema.parse(value)).toEqual(value);
  });

  it('rejects an unknown status', () => {
    expect(() => readinessSchema.parse({ status: 'fine', database: 'up', migrations: 'current' })).toThrow();
  });

  it('rejects a missing field', () => {
    expect(() => readinessSchema.parse({ status: 'ready', database: 'up' })).toThrow();
  });
});
```

- [ ] **Step 4: Run it to see it fail**

Run: `pnpm install && pnpm --filter @wilco/contracts test`
Expected: FAIL, `readinessSchema` is not exported.

- [ ] **Step 5: Implement `readinessSchema` in `packages/contracts/src/health.ts` and re-export it from `index.ts`**

`packages/contracts/package.json` has `"type": "module"`, `zod` 4.6.7 as a dependency, `vitest` 5.1.1 and `typescript` as dev dependencies. Its `tsconfig.json` extends the base and sets `module` and `moduleResolution` to `nodenext`, `declaration`, `outDir` `dist`, `rootDir` `src`, and excludes spec files from the build. Package scripts: `build` (`tsc -p tsconfig.json`), `test` (`vitest run`), `typecheck` (`tsc --noEmit`), `lint` (`prettier --check src`).

- [ ] **Step 6: Run the tests and the build**

Run: `pnpm --filter @wilco/contracts test && pnpm build && ls packages/contracts/dist/index.js packages/contracts/dist/index.d.ts`
Expected: 3 tests pass, both files listed.

- [ ] **Step 7: Checkpoint**

Commit. Files: everything created in this task plus `pnpm-lock.yaml`. Suggested message: `chore: set up workspace and contracts package`.

---

### Task 2: API with validated settings and a liveness endpoint

**Files:**
- Create: `apps/api/` from the NestJS scaffold, then `apps/api/src/config/config.ts`, `apps/api/src/health/health.controller.ts`
- Modify: `apps/api/src/main.ts`, `apps/api/src/app.module.ts`, `apps/api/package.json`, `apps/api/tsconfig.json`
- Delete: `apps/api/src/app.controller.ts`, `app.controller.spec.ts`, `app.service.ts`, `apps/api/test/app.e2e-spec.ts`, `apps/api/README.md`, `apps/api/AGENTS.md`, `apps/api/.prettierrc`, `apps/api/.gitattributes`
- Test: `apps/api/src/config/config.spec.ts`, `apps/api/test/health.e2e-spec.ts`

**Interfaces:**
- Produces: `loadConfig(env: NodeJS.ProcessEnv): Config`, `class ConfigError extends Error`, `const CONFIG: unique symbol` (injection token), and

```ts
type Config = {
  databaseUrl: string;                       // DATABASE_URL, required, postgres:// or postgresql://
  port: number;                              // PORT, integer 1 to 65535, default 3000
  nodeEnv: 'development' | 'test' | 'production'; // NODE_ENV, default 'development'
  webDist: string | undefined;               // WEB_DIST, optional directory of the built web app
};
```
- Produces: `createApp(config: Config): Promise<INestApplication>` exported from `apps/api/src/app.ts`. It builds the Nest app with everything `main.ts` applies (JSON logger, global prefix, shutdown hooks) and is what e2e tests use.
- Produces: `GET /healthz` returns 200 `{ "status": "ok" }`. REST routes get the global prefix `api/v1`; `healthz` and `readyz` are excluded from it.

- [ ] **Step 1: Generate the application**

Run from the repository root: `pnpm dlx @nestjs/cli@12.0.13 new api --directory apps/api --skip-install --skip-git --package-manager pnpm --strict`
Then: rename the package to `@wilco/api`, remove the `license` field, replace every version range with an exact pin (NestJS packages 12.5.1, `vitest` and `@vitest/coverage-v8` 5.1.1, `vite` 8.3.8, `typescript` 6.0.3, the rest as the Global Constraints say), extend `tsconfig.base.json`, add `@wilco/contracts` (`workspace:*`) and `zod` 4.6.7, add a `typecheck` script (`tsc --noEmit`), delete the files listed above. Keep the scaffold's linter (oxlint) and its two Vitest configs.

- [ ] **Step 2: Write the failing tests**

```ts
// apps/api/src/config/config.spec.ts
import { ConfigError, loadConfig } from './config.js';

const valid = { DATABASE_URL: 'postgres://wilco_app:secret@localhost:54320/wilco' };

describe('loadConfig', () => {
  it('applies defaults', () => {
    expect(loadConfig(valid)).toEqual({
      databaseUrl: valid.DATABASE_URL,
      port: 3000,
      nodeEnv: 'development',
      webDist: undefined,
    });
  });

  it('names every bad variable, not only the first', () => {
    const run = () => loadConfig({ PORT: 'eighty', NODE_ENV: 'staging' });
    expect(run).toThrow(ConfigError);
    try {
      run();
    } catch (error) {
      const message = (error as Error).message;
      expect(message).toContain('DATABASE_URL');
      expect(message).toContain('PORT');
      expect(message).toContain('NODE_ENV');
    }
  });

  it('rejects a database URL that is not PostgreSQL', () => {
    expect(() => loadConfig({ DATABASE_URL: 'mysql://localhost/wilco' })).toThrow(ConfigError);
  });

  it('never prints the value of a variable', () => {
    try {
      loadConfig({ DATABASE_URL: 'mysql://user:hunter2@localhost/wilco' });
    } catch (error) {
      expect((error as Error).message).not.toContain('hunter2');
    }
  });
});
```

```ts
// apps/api/test/health.e2e-spec.ts
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/config.js';

describe('liveness', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createApp(loadConfig({ DATABASE_URL: 'postgres://wilco_app:wilco_app@localhost:54320/wilco_test' }));
    await app.init();
  });
  afterAll(() => app.close());

  it('GET /healthz answers ok', async () => {
    await request(app.getHttpServer()).get('/healthz').expect(200, { status: 'ok' });
  });

  it('does not put health under the API prefix', async () => {
    await request(app.getHttpServer()).get('/api/v1/healthz').expect(404);
  });
});
```

- [ ] **Step 3: Run them to see them fail**

Run: `pnpm install && pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e`
Expected: FAIL, `./config.js` and `../src/app.js` do not exist.

- [ ] **Step 4: Implement `loadConfig`, `ConfigError` and `CONFIG` in `apps/api/src/config/config.ts`**

Validate with one zod object and collect all issues into one message, one line per variable, in the form `NAME: what is wrong`. Never include the received value.

- [ ] **Step 5: Implement `createApp` in `apps/api/src/app.ts`, `HealthController`, and rewrite `main.ts`**

`createApp` passes `logger: new ConsoleLogger({ json: true })`, calls `setGlobalPrefix('api/v1', { exclude: ['healthz', 'readyz'] })` and `enableShutdownHooks()`, and registers `config` under the `CONFIG` token. `main.ts` calls `loadConfig(process.env)`; on `ConfigError` it writes the message to stderr and exits with code 1; otherwise it calls `createApp` and listens on `config.port`.

- [ ] **Step 6: Run the tests**

Run: `pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api lint && pnpm --filter @wilco/api typecheck`
Expected: all pass.

- [ ] **Step 7: Check the start-up failure by hand**

Run: `pnpm --filter @wilco/api build && (cd apps/api && env -u DATABASE_URL PORT=eighty node dist/main.js; echo "exit=$?")`
Expected: two lines naming `DATABASE_URL` and `PORT`, then `exit=1`.

- [ ] **Step 8: Checkpoint**

Commit. Files: `apps/api/**`, `pnpm-lock.yaml`. Suggested message: `feat(api): add validated settings and liveness endpoint`.

---

### Task 3: Database roles, the migrate command and the first migration

**Files:**
- Create: `docker/postgres/init.sql`, `docker-compose.yml` (the `db` service only), `apps/api/src/db/create-db.ts`, `apps/api/src/db/migrate.ts`, `apps/api/src/db/migrations/index.ts`, `apps/api/src/db/migrations/0001_baseline.ts`, `apps/api/src/migrate-cli.ts`, `apps/api/test/support/db.ts`
- Modify: `apps/api/package.json` (dependencies `kysely`, `pg`, dev `@types/pg`; script `migrate`), `apps/api/vitest.config.e2e.ts` (run files one at a time)
- Test: `apps/api/test/migrate.e2e-spec.ts`

**Interfaces:**
- Produces: `createDb<T = unknown>(databaseUrl: string): Kysely<T>` from `apps/api/src/db/create-db.ts`. It builds Kysely on a `pg` pool with a 2 second connection timeout and an `error` listener on the pool, so a connection the server drops does not crash the process.
- Produces: `migrateToLatest(databaseUrl: string, appRole = 'wilco_app'): Promise<{ applied: string[] }>` (throws if any migration fails) and `migrationNames(): string[]` (sorted names of the migrations shipped in the build), both from `apps/api/src/db/migrate.ts`.
- Produces: `migrations(appRole: string): Record<string, Migration>` from `apps/api/src/db/migrations/index.ts`, keyed `0001_baseline`, `0002_...` in order. Each migration file exports a factory, for example `baseline(appRole: string): Migration`. A new migration is a new file plus one line in this index.
- Produces: the command `node dist/migrate-cli.js`. It reads `MIGRATION_DATABASE_URL` and optional `APP_DB_ROLE` (default `wilco_app`), prints one line per applied migration or `nothing to apply`, exits 0, or prints the error and exits 1. The package script `migrate` builds and then runs it.
- Produces test helpers in `apps/api/test/support/db.ts`: `TEST_MIGRATION_URL` (`postgres://wilco_migrator:wilco_migrator@localhost:54320/wilco_test`, overridable by `TEST_MIGRATION_DATABASE_URL`), `TEST_APP_URL` (`postgres://wilco_app:wilco_app@localhost:54320/wilco_test`, overridable by `TEST_DATABASE_URL`), `resetTestDatabase(): Promise<void>` (as the migration role: drop and recreate schema `public`, grant `USAGE` on it to `wilco_app`), `connect(url: string): Kysely<unknown>` (a thin wrapper over `createDb`).
- Produces: table `organisation (id uuid primary key default uuidv7(), name text not null, settings jsonb not null default '{}', created_at timestamptz not null default now())`.

- [ ] **Step 1: Write `docker/postgres/init.sql` and the `db` service**

`init.sql` creates login roles `wilco_migrator` (password `wilco_migrator`) and `wilco_app` (password `wilco_app`), databases `wilco` and `wilco_test` owned by `wilco_migrator`, and in each database revokes `CREATE` on schema `public` from `PUBLIC` and grants `USAGE` on it to `wilco_app`. These passwords are development values and the file says so in a comment. The `db` service uses image `postgres:18`, mounts the file into `/docker-entrypoint-initdb.d/`, publishes `54320:5432`, keeps data in a named volume, and has a `pg_isready` healthcheck.

Run: `docker compose up -d --wait db && docker compose exec db psql -U postgres -c '\du'`
Expected: both roles listed.

- [ ] **Step 2: Write the failing tests**

```ts
// apps/api/test/migrate.e2e-spec.ts
import { sql } from 'kysely';
import { migrateToLatest, migrationNames } from '../src/db/migrate.js';
import { TEST_APP_URL, TEST_MIGRATION_URL, connect, resetTestDatabase } from './support/db.js';

describe('migrations', () => {
  beforeEach(resetTestDatabase);

  it('applies every shipped migration to an empty database', async () => {
    const { applied } = await migrateToLatest(TEST_MIGRATION_URL);
    expect(applied).toEqual(migrationNames());
    expect(applied[0]).toBe('0001_baseline');
  });

  it('applies nothing the second time', async () => {
    await migrateToLatest(TEST_MIGRATION_URL);
    expect((await migrateToLatest(TEST_MIGRATION_URL)).applied).toEqual([]);
  });

  it('survives two runs at once', async () => {
    const [a, b] = await Promise.all([migrateToLatest(TEST_MIGRATION_URL), migrateToLatest(TEST_MIGRATION_URL)]);
    expect([...a.applied, ...b.applied].sort()).toEqual(migrationNames());
  });
});

describe('application role', () => {
  beforeEach(async () => {
    await resetTestDatabase();
    await migrateToLatest(TEST_MIGRATION_URL);
  });

  it('reads and writes working tables', async () => {
    const db = connect(TEST_APP_URL);
    await sql`insert into organisation (name) values ('Fleet')`.execute(db);
    const { rows } = await sql<{ name: string }>`select name from organisation`.execute(db);
    expect(rows).toEqual([{ name: 'Fleet' }]);
    await db.destroy();
  });

  it('reads which migrations are applied', async () => {
    const db = connect(TEST_APP_URL);
    const { rows } = await sql<{ name: string }>`select name from kysely_migration order by name`.execute(db);
    expect(rows.map((row) => row.name)).toEqual(migrationNames());
    await db.destroy();
  });

  it.each([
    ['create a table', sql`create table sneaky (id int)`],
    ['drop a table', sql`drop table organisation`],
    ['alter a table', sql`alter table organisation add column extra text`],
  ])('cannot %s', async (_label, statement) => {
    const db = connect(TEST_APP_URL);
    await expect(statement.execute(db)).rejects.toMatchObject({ code: '42501' });
    await db.destroy();
  });
});
```

- [ ] **Step 3: Run them to see them fail**

Run: `pnpm --filter @wilco/api test:e2e`
Expected: FAIL, `../src/db/migrate.js` does not exist.

- [ ] **Step 4: Implement `create-db.ts`, `test/support/db.ts`, `migrate.ts`, `migrations/index.ts`, `0001_baseline.ts` and `migrate-cli.ts`**

Use Kysely's own `Migrator` (imported from `kysely/migration` in 0.29) with a provider that returns `migrations(appRole)` from the index. Do not use `FileMigrationProvider`: a fixed list needs no file system and behaves the same under Vitest and in the built image. Kysely's PostgreSQL adapter already takes a session-level advisory lock for the whole run, which is what makes two runs at once safe. Do not add a second lock. Kysely's `migrateToLatest()` never throws: it returns `{ error, results }`, and `results` can be undefined. So throw `error` when it is set, and otherwise return the `migrationName` of every result whose `status` is `'Success'`. Migrations have `up` only and write PostgreSQL DDL with the `sql` tag.

`0001_baseline` does three things with the application role name it is given: sets default privileges so that tables the migration role creates later grant `SELECT, INSERT, UPDATE, DELETE` to it (and `USAGE` on sequences); grants `SELECT` on `kysely_migration` to it; creates `organisation`. The role name is an identifier, so pass it through `sql.ref`, never by string concatenation.

- [ ] **Step 5: Run the tests**

Run: `pnpm --filter @wilco/api test:e2e`
Expected: all pass, including `health.e2e-spec.ts` from Task 2.

- [ ] **Step 6: Run the command against the development database**

Run: `MIGRATION_DATABASE_URL=postgres://wilco_migrator:wilco_migrator@localhost:54320/wilco pnpm --filter @wilco/api migrate; echo "exit=$?"` twice.
Expected: first `applied 0001_baseline` and `exit=0`, then `nothing to apply` and `exit=0`.

- [ ] **Step 7: Checkpoint**

Commit. Files: `docker/postgres/init.sql`, `docker-compose.yml`, `apps/api/**`, `pnpm-lock.yaml`. Suggested message: `feat(api): add database roles, migrate command and baseline migration`.

---

### Task 4: Database connection, readiness, role guard and generated types

**Files:**
- Create: `apps/api/src/db/db.module.ts`, `apps/api/src/db/role-guard.ts`, `apps/api/src/db/db.types.ts` (generated), `apps/api/src/health/readiness.service.ts`
- Modify: `apps/api/src/health/health.controller.ts`, `apps/api/src/app.ts`, `apps/api/src/app.module.ts`, `apps/api/src/main.ts`, `apps/api/package.json` (dev `kysely-codegen`; scripts `db:types`, `db:types:verify`)
- Test: `apps/api/test/readiness.e2e-spec.ts`, `apps/api/test/role-guard.e2e-spec.ts`

**Interfaces:**
- Consumes: `Config`, `createApp`, `createDb`, `migrateToLatest`, `migrationNames`, the test helpers, `Readiness` from `@wilco/contracts`.
- Produces: `const KYSELY: unique symbol` (injection token for `Kysely<DB>`, where `DB` is the generated interface in `db.types.ts`), provided by `DbModule` through `createDb(config.databaseUrl)` and destroyed on shutdown.
- Produces: `assertApplicationRole(db: Kysely<unknown>): Promise<void>`. It throws `Error('DATABASE_URL must use the application role, not a role that can create tables.')` when `has_schema_privilege(current_user, 'public', 'CREATE')` is true.
- Produces: `ReadinessService.check(): Promise<Readiness>`, and `GET /readyz`, which returns the `Readiness` body with 200 when `status` is `ready` and with 503 otherwise. `check()` keeps no state between calls.
- Produces scripts: `db:types` (`kysely-codegen --dialect postgres --out-file src/db/db.types.ts --exclude-pattern 'kysely_*'`, URL from `DATABASE_URL`) and `db:types:verify` (the same with `--verify`).

Readiness rules: `database` is `up` when `select 1` succeeds within 2 seconds. `migrations` is `current` when the newest name in `kysely_migration` equals the last of `migrationNames()`, `pending` when it does not or the table is missing, `unknown` when the database is down. `status` is `ready` only for `up` and `current`.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/api/test/readiness.e2e-spec.ts
import request from 'supertest';
import { sql } from 'kysely';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/config.js';
import { createDb } from '../src/db/create-db.js';
import { migrateToLatest } from '../src/db/migrate.js';
import { ReadinessService } from '../src/health/readiness.service.js';
import { TEST_APP_URL, TEST_MIGRATION_URL, resetTestDatabase } from './support/db.js';

describe('GET /readyz', () => {
  it('is 200 and ready when the database is migrated', async () => {
    await resetTestDatabase();
    await migrateToLatest(TEST_MIGRATION_URL);
    const app = await createApp(loadConfig({ DATABASE_URL: TEST_APP_URL }));
    await app.init();
    await request(app.getHttpServer())
      .get('/readyz')
      .expect(200, { status: 'ready', database: 'up', migrations: 'current' });
    await app.close();
  });

  it('is 503 and pending when migrations have not run', async () => {
    await resetTestDatabase();
    const app = await createApp(loadConfig({ DATABASE_URL: TEST_APP_URL }));
    await app.init();
    await request(app.getHttpServer())
      .get('/readyz')
      .expect(503, { status: 'not_ready', database: 'up', migrations: 'pending' });
    await request(app.getHttpServer()).get('/healthz').expect(200);
    await app.close();
  });
});

describe('ReadinessService', () => {
  beforeAll(async () => {
    await resetTestDatabase();
    await migrateToLatest(TEST_MIGRATION_URL);
  });

  it('reports a database it cannot reach as down', async () => {
    const db = createDb('postgres://wilco_app:wilco_app@localhost:1/wilco_test');
    expect(await new ReadinessService(db as never).check()).toEqual({
      status: 'not_ready',
      database: 'down',
      migrations: 'unknown',
    });
    await db.destroy();
  });

  it('is ready again after the server drops its connections', async () => {
    const db = createDb(TEST_APP_URL);
    const service = new ReadinessService(db as never);
    expect((await service.check()).status).toBe('ready');

    const other = createDb(TEST_APP_URL);
    await sql`select pg_terminate_backend(pid) from pg_stat_activity where usename = current_user and pid <> pg_backend_pid()`.execute(other);
    await other.destroy();
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect((await service.check()).status).toBe('ready');
    await db.destroy();
  });
});
```

```ts
// apps/api/test/role-guard.e2e-spec.ts
import { assertApplicationRole } from '../src/db/role-guard.js';
import { migrateToLatest } from '../src/db/migrate.js';
import { TEST_APP_URL, TEST_MIGRATION_URL, connect, resetTestDatabase } from './support/db.js';

describe('assertApplicationRole', () => {
  beforeAll(async () => {
    await resetTestDatabase();
    await migrateToLatest(TEST_MIGRATION_URL);
  });

  it('accepts the application role', async () => {
    const db = connect(TEST_APP_URL);
    await expect(assertApplicationRole(db)).resolves.toBeUndefined();
    await db.destroy();
  });

  it('rejects the migration role', async () => {
    const db = connect(TEST_MIGRATION_URL);
    await expect(assertApplicationRole(db)).rejects.toThrow('DATABASE_URL must use the application role');
    await db.destroy();
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/api test:e2e`
Expected: FAIL, the new modules do not exist.

- [ ] **Step 3: Generate the types**

Run: `DATABASE_URL=postgres://wilco_migrator:wilco_migrator@localhost:54320/wilco pnpm --filter @wilco/api db:types`
Expected: `src/db/db.types.ts` exists and declares `Organisation` and `DB`.

- [ ] **Step 4: Implement `DbModule`, `assertApplicationRole`, `ReadinessService` and the `/readyz` route**

`main.ts` calls `assertApplicationRole` after the app is created and before it listens. If the guard throws, or the database cannot be reached at start, it writes the message to stderr and exits with code 1. A database that goes away later does not stop the process: `/readyz` reports it.

- [ ] **Step 5: Run the tests**

Run: `pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api test && pnpm --filter @wilco/api typecheck`
Expected: all pass.

- [ ] **Step 6: Check that drift is caught**

Run: `docker compose exec db psql -U wilco_migrator -d wilco -c 'alter table organisation add column drift text'` then `DATABASE_URL=postgres://wilco_migrator:wilco_migrator@localhost:54320/wilco pnpm --filter @wilco/api db:types:verify; echo "exit=$?"`
Expected: a non-zero exit. Then drop the column again and expect `exit=0`.

- [ ] **Step 7: Checkpoint**

Commit. Files: `apps/api/**`, `pnpm-lock.yaml`. Suggested message: `feat(api): add database connection, readiness endpoint and role guard`.

---

### Task 5: Web app with Beacon tokens, fonts and theme

**Files:**
- Create: `apps/web/` from the Angular scaffold, then `apps/web/.postcssrc.json`, `apps/web/src/styles/tokens.css`, `apps/web/src/app/theme/theme.service.ts`, `scripts/tokens.test.mjs`
- Modify: `apps/web/package.json`, `apps/web/angular.json`, `apps/web/tsconfig.json`, `apps/web/src/styles.css`, `apps/web/src/index.html`, root `package.json` (script `test:tokens`)
- Test: `scripts/tokens.test.mjs`, `apps/web/src/app/theme/theme.service.spec.ts`

**Interfaces:**
- Produces: `tokens.css` with every custom property from the mockups except those starting with `--face-`, under the same names (`--canvas`, `--card`, `--text`, `--text2`, `--text3`, `--accent`, `--ink`, `--on-ink`, `--st-todo` and so on). Light values sit on `:root` (the first rule in the file, written `:root {`). Each of the three rules is one flat block of declarations. Dark values sit on `:root[data-theme='dark']` and, inside `@media (prefers-color-scheme: dark)`, on `:root:not([data-theme='light'])`. It also defines `--font-sans` (`'Instrument Sans Variable', system-ui, sans-serif`), `--font-mono` (`'Martian Mono Variable', ui-monospace, monospace`) and `--font-display` (`'Big Shoulders Variable', system-ui, sans-serif`).
- Produces: `ThemeService` (root-provided) with `readonly choice: Signal<'system' | 'light' | 'dark'>` and `set(choice: 'system' | 'light' | 'dark'): void`. The choice is stored in `localStorage` under `wilco.theme`. `light` and `dark` set `data-theme` on `<html>`; `system` removes it.
- Produces: Tailwind utilities for the colour tokens through `@theme inline` in `styles.css` (for example `bg-canvas`, `bg-card`, `text-text`, `text-text2`, `bg-accent`, `bg-ink`, `text-on-ink`).

- [ ] **Step 1: Generate the application**

Run from the repository root: `pnpm dlx @angular/cli@22.3.0 new web --directory apps/web --skip-install --skip-git --style=css --ssr=false --ai-config=none --defaults`
Then: rename the package to `@wilco/web`, remove its `packageManager` field, set `cli.packageManager` to `pnpm` in `angular.json`, replace version ranges with exact pins, extend `tsconfig.base.json`, add a `typecheck` script that type-checks application and spec code without emitting (for example `ngc -p tsconfig.app.json --noEmit && tsc -p tsconfig.spec.json --noEmit`; confirm it fails on a deliberate type error) and keep `test` as `ng test --watch=false`. Add `tailwindcss`, `@tailwindcss/postcss`, the three font packages and `@wilco/contracts`. Empty `src/app/app.html` down to `<router-outlet />` and fix `app.spec.ts` to only check that the app is created. Delete the scaffold's `.prettierrc`, `.editorconfig`, `.gitignore`, `.vscode` and `README.md` from `apps/web`.

- [ ] **Step 2: Write the failing token test**

```js
// scripts/tokens.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync('apps/web/src/styles/tokens.css', 'utf8');

function mockupTokens(file) {
  const html = readFileSync(`docs/design/beacon/${file}`, 'utf8');
  const style = html.match(/<div style="(--canvas:[^"]*)"/)[1];
  const pairs = style.split(';').map((part) => part.trim()).filter((part) => part.startsWith('--'));
  return Object.fromEntries(
    pairs.map((pair) => [pair.slice(0, pair.indexOf(':')), pair.slice(pair.indexOf(':') + 1).trim()]),
  );
}

function declarations(selector) {
  const start = css.indexOf(selector);
  assert.notEqual(start, -1, `${selector} is missing`);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  return Object.fromEntries(
    body
      .split(';')
      .map((part) => part.trim())
      .filter((part) => part.startsWith('--'))
      .map((part) => [part.slice(0, part.indexOf(':')), part.slice(part.indexOf(':') + 1)]),
  );
}

const same = (a, b) => a.replace(/\s+/g, ' ').trim().toLowerCase() === b.replace(/\s+/g, ' ').trim().toLowerCase();

for (const [file, selector] of [
  ['board-light.html', ':root {'],
  ['board-dark.html', ":root[data-theme='dark']"],
  ['board-dark.html', ":root:not([data-theme='light'])"],
]) {
  test(`${selector} matches ${file}`, () => {
    const actual = declarations(selector);
    for (const [name, value] of Object.entries(mockupTokens(file))) {
      if (name.startsWith('--face-')) continue;
      assert.ok(name in actual, `${name} is missing`);
      assert.ok(same(actual[name], value), `${name} should be ${value}, is ${actual[name]}`);
    }
  });
}

test('the font tokens exist', () => {
  for (const name of ['--font-sans', '--font-mono', '--font-display']) assert.ok(css.includes(`${name}:`));
});
```

- [ ] **Step 3: Write the failing theme test**

```ts
// apps/web/src/app/theme/theme.service.spec.ts
import { TestBed } from '@angular/core/testing';
import { ThemeService } from './theme.service';

describe('ThemeService', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    TestBed.resetTestingModule();
  });

  it('follows the system until the person chooses', () => {
    const theme = TestBed.inject(ThemeService);
    expect(theme.choice()).toBe('system');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('applies and remembers a choice', () => {
    TestBed.inject(ThemeService).set('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem('wilco.theme')).toBe('dark');
  });

  it('restores the choice on the next start', () => {
    localStorage.setItem('wilco.theme', 'light');
    const theme = TestBed.inject(ThemeService);
    expect(theme.choice()).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('goes back to the system', () => {
    const theme = TestBed.inject(ThemeService);
    theme.set('dark');
    theme.set('system');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect(localStorage.getItem('wilco.theme')).toBe('system');
  });

  it('ignores a stored value it does not know', () => {
    localStorage.setItem('wilco.theme', 'sepia');
    expect(TestBed.inject(ThemeService).choice()).toBe('system');
  });

  it('still works when storage throws', () => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error('blocked');
    };
    try {
      const theme = TestBed.inject(ThemeService);
      expect(() => theme.set('dark')).not.toThrow();
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    } finally {
      Storage.prototype.setItem = original;
    }
  });
});
```

- [ ] **Step 4: Run both to see them fail**

Run: `pnpm install && node --test scripts/tokens.test.mjs; pnpm --filter @wilco/web test`
Expected: FAIL, `tokens.css` and `theme.service` do not exist.

- [ ] **Step 5: Implement `tokens.css`, `styles.css`, `.postcssrc.json` and `ThemeService`**

`.postcssrc.json` is `{ "plugins": { "@tailwindcss/postcss": {} } }`. `styles.css` imports Tailwind, the three font packages and `tokens.css`, maps the colour tokens in an `@theme inline` block that starts with `--color-*: initial;` (so Tailwind's own palette is gone and only token colours compile), and sets `body` to `background: var(--canvas); color: var(--text); font-family: var(--font-sans); margin: 0`. Copy token values from the root `<div style="--canvas: ...">` of `board-light.html` and `board-dark.html`. `ThemeService` reads storage in its constructor so the attribute is set before the first render.

- [ ] **Step 6: Run the tests and a build**

Run: `pnpm run test:tokens && pnpm --filter @wilco/web test && pnpm --filter @wilco/web build && pnpm run format:check`
Expected: all pass, and the build output contains no request to `fonts.googleapis.com` (`grep -r googleapis apps/web/dist` prints nothing).

- [ ] **Step 7: Checkpoint**

Commit. Files: `apps/web/**`, `scripts/tokens.test.mjs`, root `package.json`, `pnpm-lock.yaml`. Suggested message: `feat(web): add Angular app with Beacon tokens, fonts and theme`.

---

### Task 6: Application shell and status page

**Files:**
- Create: `apps/web/src/app/shell/top-bar.ts`, `top-bar.html`, `apps/web/src/app/status/readiness.client.ts`, `apps/web/src/app/status/status-page.ts`, `status-page.html`, `apps/web/proxy.conf.json`, `apps/web/eslint.config.js`
- Modify: `apps/web/src/app/app.ts`, `app.html`, `app.routes.ts`, `app.config.ts`, `apps/web/angular.json` (proxy, lint target, localize polyfill), `apps/web/package.json`
- Test: `apps/web/src/app/shell/top-bar.spec.ts`, `apps/web/src/app/status/status-page.spec.ts`

**Interfaces:**
- Consumes: `ThemeService`, `readinessSchema` and `Readiness` from `@wilco/contracts`, the tokens.
- Produces: `TopBar` (selector `app-top-bar`), `StatusPage` (route `''`), and `ReadinessClient` (root-provided) with `get(): Promise<Readiness | null>`. It requests `/readyz`, parses the body with `readinessSchema` whether the status is 200 or 503, and returns `null` when the request fails or the body does not parse.

What the shell shows in this milestone: the mark and the wordmark on the left, the theme control on the right, nothing else. No project switcher, navigation or search yet, because nothing is behind them. The mark is the SVG inside the first `<header>` of `docs/design/beacon/board-light.html` (24 px, orange rounded square with the beacon rings), copied exactly. The wordmark is "wilco" in `var(--font-display)`, 28 px, weight 800. The header is 64 px high with 24 px side padding.

The theme control is a radio group labelled "Theme" with three options: "System", "Light", "Dark". The selected one uses the ink pill from the mockup's selected navigation item (`background: var(--ink); color: var(--on-ink)`, radius 999 px, height 32 px).

The status page has an `<h1>` "Status" in the display font and one sentence:

| `ReadinessClient.get()` returns | Sentence |
|---|---|
| `status: 'ready'` | The API and the database are ready. |
| `database: 'down'` | The API is running, but it cannot reach the database. |
| `migrations: 'pending'` | The API is running, but the database is waiting for migrations. |
| `null` | The API cannot be reached. |

- [ ] **Step 1: Write the failing tests**

```ts
// apps/web/src/app/shell/top-bar.spec.ts
import { TestBed } from '@angular/core/testing';
import { ThemeService } from '../theme/theme.service';
import { TopBar } from './top-bar';

describe('TopBar', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  it('shows the wordmark', async () => {
    const fixture = TestBed.createComponent(TopBar);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('wilco');
  });

  it('offers three themes with the current one checked', async () => {
    const fixture = TestBed.createComponent(TopBar);
    await fixture.whenStable();
    const group = (fixture.nativeElement as HTMLElement).querySelector('[role="radiogroup"]');
    expect(group?.getAttribute('aria-label')).toBe('Theme');
    const radios = [...(group?.querySelectorAll('[role="radio"]') ?? [])];
    expect(radios.map((radio) => radio.textContent?.trim())).toEqual(['System', 'Light', 'Dark']);
    expect(radios.map((radio) => radio.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
  });

  it('changes the theme when a person picks one', async () => {
    const fixture = TestBed.createComponent(TopBar);
    await fixture.whenStable();
    const dark = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[role="radio"]')][2];
    dark?.click();
    await fixture.whenStable();
    expect(TestBed.inject(ThemeService).choice()).toBe('dark');
    expect(dark?.getAttribute('aria-checked')).toBe('true');
  });
});
```

```ts
// apps/web/src/app/status/status-page.spec.ts
import { TestBed } from '@angular/core/testing';
import type { Readiness } from '@wilco/contracts';
import { ReadinessClient } from './readiness.client';
import { StatusPage } from './status-page';

async function render(answer: Readiness | null): Promise<string> {
  TestBed.configureTestingModule({
    providers: [{ provide: ReadinessClient, useValue: { get: () => Promise.resolve(answer) } }],
  });
  const fixture = TestBed.createComponent(StatusPage);
  await fixture.whenStable();
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('StatusPage', () => {
  it.each([
    [{ status: 'ready', database: 'up', migrations: 'current' }, 'The API and the database are ready.'],
    [{ status: 'not_ready', database: 'down', migrations: 'unknown' }, 'The API is running, but it cannot reach the database.'],
    [{ status: 'not_ready', database: 'up', migrations: 'pending' }, 'The API is running, but the database is waiting for migrations.'],
    [null, 'The API cannot be reached.'],
  ] as const)('explains %j', async (answer, sentence) => {
    expect(await render(answer)).toContain(sentence);
  });

  it('has one page heading', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: ReadinessClient, useValue: { get: () => Promise.resolve(null) } }],
    });
    const fixture = TestBed.createComponent(StatusPage);
    await fixture.whenStable();
    const headings = (fixture.nativeElement as HTMLElement).querySelectorAll('h1');
    expect(headings.length).toBe(1);
    expect(headings[0]?.textContent?.trim()).toBe('Status');
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test`
Expected: FAIL, the components do not exist.

- [ ] **Step 3: Add translation support and the linter**

Run in `apps/web`: `pnpm exec ng add @angular/localize@22.3.0 --skip-confirmation` and `pnpm exec ng add angular-eslint@22.8.0 --skip-confirmation`. The second command creates `eslint.config.js` with the `templateAccessibility` rules already on and a `lint` target, so the package's `lint` script is `ng lint`. It installs slightly different versions than this plan pins: afterwards set `eslint` 10.15.0, `typescript-eslint` 8.73.0, `@eslint/js` 10.0.1 and `@angular-eslint/builder` 22.8.0, pin anything else the two commands added, and install again.

- [ ] **Step 4: Implement `TopBar`, `ReadinessClient`, `StatusPage`, the route and the dev proxy**

`app.html` is `<app-top-bar />` followed by `<main>` with the router outlet. The radio group handles arrow keys as a radio group does (one tab stop, arrows move and select). `proxy.conf.json` sends `/api`, `/healthz`, `/readyz` and `/mcp` to `http://localhost:3000`, and `angular.json` uses it for `serve`. Every visible string carries an `i18n` attribute or goes through `$localize`.

- [ ] **Step 5: Run the tests, the linter and the build**

Run: `pnpm --filter @wilco/web test && pnpm --filter @wilco/web lint && pnpm --filter @wilco/web typecheck && pnpm --filter @wilco/web build && pnpm run format:check`
Expected: all pass.

- [ ] **Step 6: Look at it**

Run the API (`DATABASE_URL=postgres://wilco_app:wilco_app@localhost:54320/wilco pnpm --filter @wilco/api start`) and the web app (`pnpm --filter @wilco/web start`), open `http://localhost:4200`, and take a screenshot in light and in dark. Compare the mark, the wordmark and the selected pill with the top-left of `docs/design/beacon/board-light.png` and `board-dark.png`. Check with the keyboard alone that the theme control can be reached and changed and that focus is visible. Report what was checked and attach the screenshots.

- [ ] **Step 7: Checkpoint**

Commit. Files: `apps/web/**`, `pnpm-lock.yaml`. Suggested message: `feat(web): add application shell and status page`.

---

### Task 7: One image, and compose that starts everything

**Files:**
- Create: `apps/api/src/web/static-web.module.ts`, `apps/api/src/web/reserved-not-found.module.ts`, `apps/api/test/fixtures/web/index.html`, `Dockerfile`, `.dockerignore`, `scripts/smoke.sh`
- Modify: `apps/api/src/app.ts`, `apps/api/package.json` (dependency `@nestjs/serve-static`), `docker-compose.yml` (services `migrate` and `app`)
- Test: `apps/api/test/static-web.e2e-spec.ts`, `scripts/smoke.sh`

**Interfaces:**
- Consumes: `Config.webDist`, `createApp`, the migrate command.
- Produces: when `webDist` is set, the API serves that directory at `/` and answers any other GET that is not under `/api`, `/healthz`, `/readyz` or `/mcp` with its `index.html`. When it is not set, nothing is served (development uses the Angular dev server).
- Produces: an image whose default command is `node apps/api/dist/main.js`, which also contains `apps/api/dist/migrate-cli.js` and the built web app at `/app/web` with `WEB_DIST=/app/web`. It runs as the non-root `node` user and listens on 3000.
- Produces: compose services `db`, `migrate` (runs the migrate command once with the migration role, after `db` is healthy) and `app` (starts after `migrate` completed successfully, connects as `wilco_app`, publishes `3000:3000`, has a healthcheck on `/readyz`). A comment at the top says this file is a development setup with example passwords.

- [ ] **Step 1: Write the failing test**

`apps/api/test/fixtures/web/index.html` contains `<!doctype html><title>fixture</title><app-root></app-root>`.

```ts
// apps/api/test/static-web.e2e-spec.ts
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/config.js';
import { migrateToLatest } from '../src/db/migrate.js';
import { TEST_APP_URL, TEST_MIGRATION_URL, resetTestDatabase } from './support/db.js';

const WEB_DIST = fileURLToPath(new URL('./fixtures/web', import.meta.url));

describe('serving the web app', () => {
  let app: INestApplication;
  beforeAll(async () => {
    await resetTestDatabase();
    await migrateToLatest(TEST_MIGRATION_URL);
    app = await createApp(loadConfig({ DATABASE_URL: TEST_APP_URL, WEB_DIST }));
    await app.init();
  });
  afterAll(() => app.close());

  it('serves the app at the root', async () => {
    const response = await request(app.getHttpServer()).get('/').expect(200);
    expect(response.text).toContain('<app-root>');
  });

  it('serves the app for a deep link', async () => {
    const response = await request(app.getHttpServer()).get('/projects/FLT/issues/449').expect(200);
    expect(response.text).toContain('<app-root>');
  });

  it.each(['/api/v1/nothing-here', '/api/nothing', '/mcp'])('answers %s with a JSON 404, not the app', async (path) => {
    const response = await request(app.getHttpServer()).get(path).expect(404);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.text).not.toContain('<app-root>');
  });

  it('keeps the health endpoints', async () => {
    await request(app.getHttpServer()).get('/healthz').expect(200, { status: 'ok' });
    await request(app.getHttpServer()).get('/readyz').expect(200);
  });

  it('does not mistake a path that only starts like a reserved one', async () => {
    const response = await request(app.getHttpServer()).get('/apiary').expect(200);
    expect(response.text).toContain('<app-root>');
  });
});

describe('without a web build', () => {
  it('serves no HTML', async () => {
    const app = await createApp(loadConfig({ DATABASE_URL: TEST_APP_URL }));
    await app.init();
    await request(app.getHttpServer()).get('/').expect(404);
    await app.close();
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test:e2e`
Expected: FAIL, `/` answers 404 with a web build configured.

- [ ] **Step 3: Implement `StaticWebModule` and `ReservedNotFoundModule`**

`StaticWebModule` wraps `ServeStaticModule` from `@nestjs/serve-static` with `rootPath: config.webDist` and `exclude: ['/api{/*path}', '/mcp{/*path}']` (Express 5 path syntax), and is registered in `createApp` only when `config.webDist` is set. `/healthz` and `/readyz` need no exclude because they are real routes.

Exclude patterns alone are not enough: with a global prefix, NestJS answers unknown paths with JSON only under `/api/v1`, and anything else that the static module skips gets Express's HTML 404. So `ReservedNotFoundModule` has one controller whose handler is mapped with `@All(['api', 'api/{*rest}', 'mcp', 'mcp/{*rest}'])` and throws `NotFoundException`. Those four paths are added to the `exclude` list of `setGlobalPrefix` next to `healthz` and `readyz`. The module is always registered and must be imported last, after every module with real routes, or it hides them.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test:e2e`
Expected: all pass.

- [ ] **Step 5: Write `Dockerfile`, `.dockerignore`, the two compose services and `scripts/smoke.sh`**

A multi-stage build on `node:24-slim`: install with the frozen lockfile, build all three packages, then a runtime stage with production dependencies only, the API's `dist`, the contracts' `dist` and Angular's browser output. Assemble the API with its production dependencies and the workspace link to `@wilco/contracts` using `pnpm --filter @wilco/api deploy --prod <dir>`, with whatever workspace setting pnpm 12 asks for to allow it. The image has no curl, so the `app` healthcheck is `node -e "fetch('http://localhost:3000/readyz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"`. `scripts/smoke.sh` (`set -euo pipefail`) runs `docker compose up --build -d --wait`, then checks that `curl -fsS http://localhost:3000/readyz` contains `"status":"ready"`, that `curl -fsS http://localhost:3000/` contains `<app-root`, that `docker compose exec app id -u` is not `0`, and that `docker compose exec app printenv DATABASE_URL` contains `wilco_app`. It prints `smoke ok` at the end and always runs `docker compose down` on exit, without removing volumes.

- [ ] **Step 6: Run the smoke test from a clean state**

Run: `docker compose down -v && ./scripts/smoke.sh`
Expected: `smoke ok`. Then run `docker compose up -d --wait`, open `http://localhost:3000`, confirm the status page says "The API and the database are ready.", and run `docker compose down`.

- [ ] **Step 7: Checkpoint**

Commit. Files: `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `scripts/smoke.sh`, `apps/api/**`, `pnpm-lock.yaml`. Suggested message: `feat: serve the web app from the API and add the container image`.

---

### Task 8: The CI script and the workflow that runs it

**Files:**
- Create: `scripts/ci.sh`, `.github/workflows/ci.yml`
- Modify: root `package.json` (script `ci`)

**Interfaces:**
- Consumes: every script from the earlier tasks.
- Produces: `pnpm run ci`, which runs `scripts/ci.sh`. The workflow does nothing but set up Node and pnpm and call it, so a green local run means a green CI run.

`scripts/ci.sh` (`set -euo pipefail`) runs, in this order:

1. `pnpm install --frozen-lockfile`
2. `docker compose up -d --wait db`
3. `pnpm run format:check`
4. `pnpm run build` (contracts first, because the others import its output)
5. `pnpm run lint`
6. `pnpm run typecheck`
7. `pnpm run test:tokens`
8. reset the test database with `docker compose exec -T db psql -U wilco_migrator -d wilco_test -c 'drop schema public cascade; create schema public; grant usage on schema public to wilco_app'`, apply migrations with `MIGRATION_DATABASE_URL=postgres://wilco_migrator:wilco_migrator@localhost:54320/wilco_test node apps/api/dist/migrate-cli.js`, then run `db:types:verify` with `DATABASE_URL` set to the same URL
9. `pnpm run test` and `pnpm --filter @wilco/api test:e2e`

End-to-end browser flows and the smoke test are not part of it yet. They join with the first real flow in milestone 3.

The workflow triggers on `push` and `pull_request`, runs on `ubuntu-latest`, uses `actions/checkout`, `pnpm/action-setup` (version from `packageManager`) and `actions/setup-node` with `node-version-file: .nvmrc` and the pnpm cache, then `pnpm run ci`. Pin each action to a full commit SHA with the version in a comment.

- [ ] **Step 1: Write `scripts/ci.sh`, the `ci` script and the workflow**

- [ ] **Step 2: Run it**

Run: `docker compose down -v && pnpm run ci; echo "exit=$?"`
Expected: `exit=0`.

- [ ] **Step 3: Prove that each gate can fail**

One at a time, make each of these changes, run `pnpm run ci`, expect a non-zero exit at the named step, and undo the change: an unformatted line in `packages/contracts/src/health.ts` (format check); an unused variable in `apps/web/src/app/app.ts` (lint); a wrong type in `apps/api/src/config/config.spec.ts`, which the build does not compile (typecheck); a changed colour in `tokens.css` (token test); a new migration `0002_drift.ts`, registered in the index, that adds a column without regenerating types (types verify); a changed expected value in `health.spec.ts` (tests). Report the six results.

- [ ] **Step 4: Checkpoint**

Commit. Files: `scripts/ci.sh`, `.github/workflows/ci.yml`, root `package.json`. Suggested message: `ci: add the CI script and workflow`.

---

### Task 9: README

**Files:**
- Modify: `README.md` (it exists with only the heading `# wilco`)

- [ ] **Step 1: Write `README.md`**

Sections, in this order: one paragraph on what wilco is (from section 1 of the spec, and that it is at an early stage); "Run it" (`docker compose up`, then `http://localhost:3000`; a note that the compose file is a development setup with example passwords); "Develop" (Node from `.nvmrc`, `pnpm install`, `docker compose up -d db`, the migrate command, how to start the API and the web app, `pnpm run ci`); "Design" (links to the spec, the plans folder and `docs/design/beacon/`); "Licence" (one sentence: the licence has not been chosen yet).

- [ ] **Step 2: Follow the README on a clean copy**

Copy the working tree without `node_modules`, `dist` and `.angular` to a temporary directory, and run the "Run it" and "Develop" commands there exactly as written. Do not use `git stash` or `git clean` for this.
Expected: both work without a step that is missing from the README.

- [ ] **Step 3: Checkpoint**

Files: `README.md`. Suggested message: `docs: write the README`.

---

## Done for this milestone

- `docker compose down -v && ./scripts/smoke.sh` prints `smoke ok`.
- `pnpm run ci` exits 0, and each of its six gates was seen to fail when it should.
- The shell matches the mark, wordmark and selected pill of the Beacon mockups in light and dark, checked on screenshots.
- The API refuses to start with bad settings or with the migration role, and the application role cannot change the schema.

## As built (2026-11-20)

Where the code departs from this plan, one line each:

- The controller made the commits; implementers left the tree ready instead of committing.
- The licence is postponed: no `LICENSE` file and no `license` field until the owner chooses.
- The contracts use `zod/mini`, so the web bundle does not carry full zod; the API's settings use full zod.
- The API logger is off under `NODE_ENV=test`, and the in-process e2e tests pass `NODE_ENV: 'test'` (the test that spawns `dist/main.js` does not).
- Settings: an empty value counts as unset, and `WEB_DIST` must contain `index.html`.
- `init.sql` also revokes TEMPORARY on both databases, and the `db` healthcheck asks over TCP.
- The migrate command prints one plain error line, and an empty `APP_DB_ROLE` falls back to the default role.
- `ThemeService` is created by an app initializer, the favicon is replaced, and `@angular/forms` is removed.
- The web app has a not-found page; the status sentence sits in a `role="status"` region, falls back to the database message when the database is down, and the readiness client gives up after 5 s.
- The web modules are wired in `AppModule.forRoot(config)`.
- The base image is pinned by Node version, and the Dockerfile has a `pnpm fetch` layer so dependencies are cached.
- `scripts/smoke.sh` prints the service logs when it fails.
- Compose shares one image tag between `migrate` and `app`.
- `scripts/ci.sh` checks the Node version first.
- The README has an extra section on what is here today.
- Reserved paths are no longer a catch-all module: a final handler registered after `init()` answers every unmatched request with a JSON 404, and a filter gives Nest's own 404 under `/api/v1` the same body.
- The role guard runs in the API's start-up (`DbModule.onModuleInit`), also refuses a role that can create in the database or create temporary tables, and the API refuses to start with `MIGRATION_DATABASE_URL` set.
- Every response carries security headers and a Content-Security-Policy; critical-CSS inlining is off so the built `index.html` has no inline handler; hashed assets are cached for a year and `index.html` is revalidated.
- Compose publishes its ports on loopback only.
- CI builds the container image and runs on pull requests and on pushes to `main`.
