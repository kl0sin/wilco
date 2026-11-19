# wilco

wilco is an open-source issue tracker that a team hosts itself and uses instead of Jira. The plan is Scrum and Kanban boards, a backlog with sprints, a small service desk with a public request form, a complete change history, and an MCP server so that the AI assistant a person already uses can do everyday issue work as that person. It is at an early stage: today it is a skeleton.

## What is here today

The repository holds the NestJS API, the Angular web app and the PostgreSQL setup, with the web app showing a status page. There are health endpoints (`/healthz` and `/readyz`), database migrations, a container image and CI. There are no issues, boards or accounts yet. The roadmap is in section 16 of [the design](docs/superpowers/specs/2026-11-19-wilco-design.md).

## Run it

You need Docker with Compose.

```sh
docker compose up
```

This builds one image, runs the migrations once as a separate database role, and starts the app. Open http://localhost:3000. Check that it is ready at http://localhost:3000/readyz.

The compose file is a development setup. Every password in it and in `docker/postgres/init.sql` is an example value. A real deployment sets its own.

There are two database roles. `wilco_migrator` owns the tables and runs the migrations. `wilco_app` is what the running API uses, and it cannot change the schema. The API refuses to start as a role that can.

PostgreSQL is published on host port 54320. `docker/postgres/init.sql` runs only when the data volume is empty. After you change it, recreate the volume with `docker compose down -v`, which deletes the data.

To build and check the whole stack in one go, run `./scripts/smoke.sh`. It prints `smoke ok` when the stack builds, starts and answers.

## Develop

You need Docker, Node 24.15 or newer (`.nvmrc` holds `24`) and pnpm 12.4.1.

```sh
pnpm install
pnpm --filter @wilco/contracts build
docker compose up -d --wait db
```

`pnpm build` builds every package, so it can replace the second command. Now apply the migrations as the migration role:

```sh
MIGRATION_DATABASE_URL=postgres://wilco_migrator:wilco_migrator@localhost:54320/wilco pnpm --filter @wilco/api migrate
```

Start the API on port 3000 as the application role:

```sh
DATABASE_URL=postgres://wilco_app:wilco_app@localhost:54320/wilco pnpm --filter @wilco/api start
```

In a second terminal, start the web dev server on http://localhost:4200. It proxies `/api`, `/healthz`, `/readyz` and `/mcp` to the API (see `apps/web/proxy.conf.json`).

```sh
pnpm --filter @wilco/web start
```

The database types in `apps/api/src/db/db.types.ts` are generated from the migrated database and committed. After a migration changes the schema, regenerate them with the migration role, then check them:

```sh
DATABASE_URL=postgres://wilco_migrator:wilco_migrator@localhost:54320/wilco pnpm --filter @wilco/api db:types
DATABASE_URL=postgres://wilco_migrator:wilco_migrator@localhost:54320/wilco pnpm --filter @wilco/api db:types:verify
```

`pnpm run ci` runs everything CI runs: install, format, build, lint, type checks, tests and the generated types check. It starts the `db` container and leaves it running.

```sh
pnpm run ci
```

## Design

- [The product design](docs/superpowers/specs/2026-11-19-wilco-design.md)
- [The implementation plans](docs/superpowers/plans/)
- [The Beacon mockups](docs/design/beacon/)

## Licence

The licence has not been chosen yet.
