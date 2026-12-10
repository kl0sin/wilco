# Back up, restore and upgrade

<!-- also: backup, backups, pg_dump, restore, recovery, disaster recovery, upgrade, update, new version, migrations, attachments volume -->

wilco keeps its data in two places: the PostgreSQL database, and the `files` volume that holds the attachments' files. Back up both, the database first, so every row has its bytes.

## Back up

From the folder of the compose file:

1. The database:

   ```sh
   docker compose exec db pg_dump -U wilco_migrator wilco > wilco.sql
   ```

2. The files volume, where `<project>` is the compose project's name (`wilco` for a checkout named so):

   ```sh
   docker run --rm -v <project>_files:/f -v "$PWD":/b busybox tar czf /b/wilco-files.tgz -C /f .
   ```

A backup without the volume loses every file. One without the database loses which issue a file belongs to.

Outside the image the API keeps the files in `ATTACHMENTS_DIR` (by default `.data/attachments` under its working directory). Back up that folder instead of the volume.

## Restore

1. Stop the app: `docker compose stop app`.
2. Make the `wilco` database empty again, as `init.sql` makes it. This deletes what is in it:

   ```sh
   docker compose exec -T db psql -v ON_ERROR_STOP=1 -U postgres -d postgres <<'SQL'
   DROP DATABASE IF EXISTS wilco WITH (FORCE);
   CREATE DATABASE wilco OWNER wilco_migrator;
   REVOKE TEMPORARY ON DATABASE wilco FROM PUBLIC;
   \connect wilco
   REVOKE CREATE ON SCHEMA public FROM PUBLIC;
   GRANT USAGE ON SCHEMA public TO wilco_app;
   SQL
   ```

3. Load the backup as the migration role. It brings the application role's grants with it:

   ```sh
   docker compose exec -T db psql -v ON_ERROR_STOP=1 -U wilco_migrator wilco < wilco.sql
   ```

4. Unpack the files into the volume:

   ```sh
   docker run --rm -v <project>_files:/f -v "$PWD":/b busybox tar xzf /b/wilco-files.tgz -C /f
   ```

5. Start the app: `docker compose up -d --wait app`.

## Upgrade

The migrations run as the migration role before the new API starts.

With the published image ([Install wilco on a server](install-on-a-server.md#upgrade)), back up, then in the install's folder (when `WILCO_IMAGE` names a full version such as `0.1.1`, change it to the new one first):

```sh
docker compose pull
docker compose up -d --wait
```

With the compose file in the repository, which builds the image:

1. Get the new version of the repository.
2. Build the image:

   ```sh
   docker compose build app
   ```

3. Run the migrations first:

   ```sh
   docker compose run --rm --no-deps migrate
   ```

4. Start the new app:

   ```sh
   docker compose up -d --no-deps --wait app
   ```

`docker compose up` alone does the same in order: `app` waits for `migrate` to finish. The migration role must own the database (as `init.sql` makes it), since a migration creates the `pg_trgm` extension for the text search. Back up before an upgrade: a migration is not undone by starting the older image.

After Docker restarts, start the database and the app with `docker compose up -d --wait db app`.

The image is built on `node:<version>-slim` and `postgres:18` by tag, not by digest, so a rebuild takes the newest patch of each: security fixes arrive with no change here, and so could a broken or tampered base. To build from exactly the bases you checked, pin them by digest (`FROM node:24.22.3-slim@sha256:…` in the `Dockerfile`, `image: postgres:18@sha256:…` in the compose file) and move the pins yourself. The image reports its health from `/readyz`, so `docker ps` and an orchestrator see when the API cannot reach its database.
