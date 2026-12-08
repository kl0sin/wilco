# Install wilco on a server

<!-- also: server, VPS, Azure, AWS, virtual machine, production, HTTPS, Caddy, Docker image, GHCR, update, upgrade -->

A real install runs the published image `ghcr.io/kl0sin/wilco` with the files in the repository's `deploy/` folder: PostgreSQL 18, wilco, and Caddy in front for https. You fill in one `.env` file; nothing is built on the server.

## Before you start

- A Linux server with Docker and Docker Compose. The image is for `linux/amd64` (Intel and AMD processors).
- A domain, such as `wilco.example.com`, pointing at the server, with ports 80 and 443 open to it. Caddy gets the certificate for it.
- A Google Workspace and a Google OAuth client. Google Workspace sign-in is the only way into a real install. See [Set up sign-in](sign-in.md#google): the client's redirect URI is `https://<your domain>/api/auth/callback/google`.

## Install

1. On the server, make a folder and download the four files into it:

   ```sh
   mkdir wilco && cd wilco
   for f in compose.yml Caddyfile init-db.sql .env.example; do
     curl -fsSLO "https://raw.githubusercontent.com/kl0sin/wilco/v0.1.0/deploy/$f"
   done
   ```

   Or clone the repository and work in its `deploy` folder.

2. Copy the settings file:

   ```sh
   cp .env.example .env
   ```

3. Make the secrets. Run `openssl rand -hex 32` three times and put one result in each of `POSTGRES_PASSWORD`, `WILCO_MIGRATOR_PASSWORD` and `WILCO_APP_PASSWORD`. Use hex: the two role passwords go into a `postgres://` address, where the `/` and `+` of base64 break it. Run `openssl rand -base64 32` once for `BETTER_AUTH_SECRET`.
4. Fill in the rest of `.env`: `WILCO_DOMAIN`, `ALLOWED_EMAIL_DOMAINS`, `OWNER_EMAIL`, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Each line of `.env.example` says what it is, and [Settings](settings.md) has the details.
5. Start it:

   ```sh
   docker compose up -d --wait
   ```

   This sets up the database, runs the migrations, starts wilco and Caddy, and returns once wilco is ready. If a value is missing, Compose stops with a line that names it.

6. Open `https://<your domain>`. The person in `OWNER_EMAIL` signs in first and becomes the Owner. Everyone else from the allowed domains then signs in as a Member.

The database passwords are read only the first time, when the database volume is empty. Changing them in `.env` later does not change them in the database.

`TRUSTED_PROXIES` is set to `1` in `compose.yml`, for Caddy, the one proxy in front of wilco. If you put another proxy or a load balancer in front of the server, read [Run behind a proxy and on the internet](proxy-and-internet.md) and change it.

## Upgrade

1. Back up first. See [Back up, restore and upgrade](backups-and-upgrades.md).
2. In the install's folder, get the new image and start it:

   ```sh
   docker compose pull
   docker compose up -d --wait
   ```

The migrations run before the new wilco starts: `app` waits until `migrate` has finished.

The tag in `WILCO_IMAGE` decides what `pull` takes:

- `ghcr.io/kl0sin/wilco:0.1`, the default, takes every patch release of 0.1 (0.1.1, 0.1.2). A patch release never asks you for a step.
- For a new minor version, change the tag in `.env`, for example to `0.2`, then pull and start as above. Read that version's part of the [changelog](../../CHANGELOG.md) first: a step it asks for comes first under the version.
- To stay on exactly one version, use the full number, such as `0.1.0`.

To hear of a new release, open the repository on GitHub and choose **Watch** › **Custom** › **Releases**.

## Back up and restore

Follow [Back up, restore and upgrade](backups-and-upgrades.md), in the install's folder. The compose project's name is the folder's name (`wilco` with the commands above), so the files volume is `wilco_files`.

## If it does not start

| You see                                                  | Do this                                                                                                   |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `required variable … is missing a value`                 | Fill in that value in `.env`.                                                                             |
| `docker compose logs app` shows lines such as `OWNER_EMAIL: …` | Each line names a setting and what is wrong with it. Fix it in `.env` and run `docker compose up -d --wait` again. |
| `migrate` exits with `password authentication failed`    | The role passwords in `.env` changed after the first start: put the first ones back. Or the first start could not set up the database (`docker compose logs db` says why): on a new install with no data yet, `docker compose down -v` and start again. |
| The browser cannot reach the domain                      | Check that the domain points at the server and that ports 80 and 443 are open. `docker compose logs caddy` says why a certificate failed. |
