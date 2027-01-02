# Install wilco

<!-- also: install, setup, Docker, Docker Compose, deploy, self-host, server, PostgreSQL, requirements, getting started -->

wilco is one container image (the API serves the web app) and PostgreSQL 18. The repository's `docker-compose.yml` runs both.

## Try it on your computer

You need Docker with Compose.

1. In a clone of the repository, run:

   ```sh
   docker compose up
   ```

   This builds one image, runs the migrations once as a separate database role, and starts the app. The first run spends most of its time building the image; later runs reuse it. The first lines say `pull access denied for wilco`: Compose looks for the image online before it builds it, and that is expected. With `docker compose up -d --wait` it runs in the background and the command returns once the app is ready.

2. Open http://localhost:3000. http://localhost:3000/readyz answers when it is ready (`/healthz` answers while the process runs).
3. On the sign-in page, type `anna@example.com` and any name, such as Anna K., and click **Sign in**. That account is the Owner.
4. Click **New project** to make the first project, then **New issue** in it. See [Create a project](../guide/admin/create-a-project.md).
5. To connect Claude or another assistant, open **Connect your assistant** in the sidebar. See [Connect Claude or another assistant](../guide/assistants/connect-an-assistant.md).

To fill it with invented demo data, see "Demo data" in [CONTRIBUTING.md](../../CONTRIBUTING.md#demo-data): it needs Node 24 and pnpm as well, and signs in as the seven demo people.

To stop it, press Ctrl+C, or run `docker compose down` in the same folder. `docker compose down -v` also deletes the data.

### Beside another copy

Compose names the stack after the folder, and the stack takes port 3000, port 54320 and the image name `wilco:dev`. A second copy, such as another clone in a folder also called `wilco`, would take over the first one's containers and data. Give the second copy its own name, ports and image in a file `.env` next to `docker-compose.yml` (git ignores it):

```sh
COMPOSE_PROJECT_NAME=wilco-try
WILCO_PORT=3200
WILCO_DB_PORT=54420
WILCO_IMAGE=wilco:try
```

Then `docker compose up` in that folder starts it on http://localhost:3200, and every later `docker compose` command there acts on it alone. `WILCO_PORT` also sets the address the app expects in the browser, so open it as `localhost`, with that port. The demo seed then needs the address too: `WILCO_URL=http://localhost:3200 pnpm demo:seed`.

## What the compose file is

The compose file is a development setup:

- Every password in it and in `docker/postgres/init.sql` is an example value.
- `NODE_ENV` is `development` and the development sign-in is on, so anyone who reaches port 3000 can sign in as `anna@example.com`, the configured `OWNER_EMAIL`, and become Owner, without proof. See [Set up sign-in](sign-in.md#the-development-sign-in).
- That is why it publishes its ports on loopback only (`127.0.0.1`).
- Customer Service's mail goes only to the app's log (`SMTP_URL=log:`), so a project can switch Customer Service on without a mail server. A customer's sign-in link is in `docker compose logs app`. `log:` works only beside the development sign-in.

## Make it a real install

[Install wilco on a server](install-on-a-server.md) makes all of these changes for you, with the published image and the files in `deploy/`. The list says what each change is, for an install of your own. Each setting is in [Settings](settings.md).

1. Replace the example passwords: the PostgreSQL superuser's (`POSTGRES_PASSWORD` of the `db` service in the compose file) and the two database roles' (`docker/postgres/init.sql`).
2. In `init.sql`, drop the lines for the databases `wilco_test` and `wilco_e2e`: they are for the tests, and a real install needs only `wilco`.
3. Remove the `ports` of the `db` service. The API and the migrate command reach the database inside Compose's network; a published port only lets more in.
4. Set your own `DATABASE_URL` (the application role) and, for the migrate command only, `MIGRATION_DATABASE_URL` (the migration role, with its password). With `NODE_ENV=production` the migrate command refuses an example password.
5. Set `NODE_ENV=production`. The image's default is `production`; the compose file overrides it for the app and the migrate command.
6. Set `WILCO_BASE_URL` to the `https` address people open.
7. Set your own `BETTER_AUTH_SECRET`, at least 32 characters: `openssl rand -base64 32`.
8. Set your own `OWNER_EMAIL`, and `ALLOWED_EMAIL_DOMAINS` if your people join by their Workspace domain (leave it empty to let people in by invitation only).
9. Set up sign-in, by email (`EMAIL_SIGN_IN=true`, `SMTP_URL`, `MAIL_FROM`) or with Google (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) or both, and leave `DEV_SIGN_IN` off. See [Set up sign-in](sign-in.md).
10. For Customer Service, set `SMTP_URL` to your mail server, such as `smtps://user:pass@smtp.example:465`, and `MAIL_FROM` to who the mail comes from, such as `Support <support@example.com>`, or remove both. Without them no project can switch Customer Service on, and `SMTP_URL=log:` is refused once `DEV_SIGN_IN` is off.
11. Run it behind a reverse proxy with `TRUSTED_PROXIES` set to match it. See [Run behind a proxy and on the internet](proxy-and-internet.md).
12. Keep the `files` volume, which holds the attachments, and back it up with the database. See [Back up, restore and upgrade](backups-and-upgrades.md).

The API refuses to start with the development sign-in, or with an example secret from this repository, unless `WILCO_BASE_URL` is `http` on this computer (`localhost`, `127.0.0.1` or `[::1]`) and `NODE_ENV` is not `production`. With `NODE_ENV=production` it also refuses an `http` address. [Settings](settings.md#what-the-api-refuses-to-start-with) lists every refusal.

## The two database roles

- `wilco_migrator` owns the tables and runs the migrations (the `migrate` service, `node apps/api/dist/migrate-cli.js`).
- `wilco_app` is what the running API uses. It cannot change the schema, and the API refuses to start as a role that can.

`docker/postgres/init.sql` creates both, the databases `wilco`, `wilco_test` and `wilco_e2e`, and their grants. It runs only when the data volume is empty. After you change it, recreate the volume with `docker compose down -v`, which deletes the data.

## The database port

PostgreSQL is published on host port 54320, on loopback only. Address it as `127.0.0.1`, never `localhost`: `localhost` dials `[::1]` first, where nothing listens, and because 54320 is inside the ephemeral port range such a dial now and then leaves from port 54320 itself, connects to itself and hangs until the connect timeout. The tests refuse a `localhost` database URL.

## If it does not start

| You see                                                    | Do this                                                                                                       |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| The API stops with lines such as `WILCO_BASE_URL: …`       | Each line names a setting and what is wrong with it. Fix it in [Settings](settings.md) and start again.        |
| `DEV_SIGN_IN: no sign-in method is on`                     | Set `EMAIL_SIGN_IN=true` with `SMTP_URL` and `MAIL_FROM`, or both Google settings, or `DEV_SIGN_IN=true` on a development instance.                                     |
| Port 3000 is taken                                         | The development API (`pnpm --filter @wilco/api start`) uses it too. Stop one, or move this copy: see [Beside another copy](#beside-another-copy). |
| A change to `init.sql` has no effect                       | It runs only on an empty volume: `docker compose down -v`, which deletes the data.                            |
