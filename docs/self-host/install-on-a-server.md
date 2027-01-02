# Install wilco on a server

<!-- also: server, VPS, Azure, AWS, virtual machine, production, HTTPS, Caddy, Docker image, GHCR, update, upgrade, SMTP, email, mail, Communication Services -->

A real install runs the published image `ghcr.io/kl0sin/wilco` with the files in the repository's `deploy/` folder: PostgreSQL 18, wilco, and Caddy in front for https. You fill in one `.env` file; nothing is built on the server.

## Before you start

- A Linux server with Docker Engine and its Compose plugin, version 2 (`docker compose version`), installed as [Docker's own guide](https://docs.docker.com/engine/install/) says. The `docker.io` package of Ubuntu's own repository has no `docker compose`.
- An Intel or AMD processor: the image is for `linux/amd64`. On an ARM server `docker compose pull` stops with `no matching manifest`. There, build the image from the release instead (`git clone --branch v0.3.0 https://github.com/kl0sin/wilco.git`, then `docker build --build-arg WILCO_VERSION=0.3.0 -t wilco:0.3.0 .` in it), set `WILCO_IMAGE=wilco:0.3.0` in `.env`, and leave out `docker compose pull`: an upgrade builds the new release the same way.
- A domain, such as `wilco.example.com`, pointing at the server, with ports 80 and 443 open to it. Caddy gets the certificate for it.
- A way for your people to sign in: an SMTP server, so wilco emails them a link, or a Google OAuth client, or both. See [Set up sign-in](sign-in.md). With a link by email you need nothing from Google. With Google, the client's redirect URI is `https://<your domain>/api/auth/callback/google`. To let in accounts outside your Workspace, such as Gmail ones, the OAuth consent screen must be **External** and published.

## Install

1. On the server, make a folder and download the four files into it:

   ```sh
   mkdir wilco && cd wilco
   for f in compose.yml Caddyfile init-db.sql .env.example; do
     curl -fsSLO "https://raw.githubusercontent.com/kl0sin/wilco/v0.3.0/deploy/$f"
   done
   ```

   Or clone the release, `git clone --branch v0.3.0 https://github.com/kl0sin/wilco.git`, and work in its `deploy` folder.

2. Copy the settings file:

   ```sh
   cp .env.example .env
   ```

3. Make the secrets. Run `openssl rand -hex 32` three times and put one result in each of `POSTGRES_PASSWORD`, `WILCO_MIGRATOR_PASSWORD` and `WILCO_APP_PASSWORD`. Use hex, not a password of your own: the two role passwords go into a `postgres://` address, where characters such as `@`, `/`, `:`, `#` or `+` break it. Run `openssl rand -base64 32` once for `BETTER_AUTH_SECRET`.
4. Fill in the rest of `.env`: `WILCO_DOMAIN` (the name alone, such as `wilco.example.com`, with no `https://`), `ALLOWED_EMAIL_DOMAINS` (optional: leave it empty to let people in by invitation only), `OWNER_EMAIL`, and how people sign in: `EMAIL_SIGN_IN=true`, or `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, or all three. Sign-in by email and Customer Service need `SMTP_URL` and `MAIL_FROM`, both or neither, such as `smtps://user:pass@smtp.example:465` and `Support <support@example.com>` (see [Mail](#mail)). `SMTP_URL=log:` only writes mail to the log and is for development: it is refused without `DEV_SIGN_IN=true`. Each line of `.env.example` says what it is, and [Settings](settings.md) has the details.
5. Start it:

   ```sh
   docker compose up -d --wait
   ```

   This sets up the database, runs the migrations, starts wilco and Caddy, and returns once wilco is ready. If a value is missing, Compose stops with a line that names it.

6. Open `https://<your domain>`. The person in `OWNER_EMAIL` signs in first and becomes the Owner. Everyone else from the allowed domains then signs in as a Member. Anyone else joins by invitation: the Owner invites them on **People**.

The database passwords are read only the first time, when the database volume is empty. Changing them in `.env` later does not change them in the database.

`TRUSTED_PROXIES` is set to `1` in `compose.yml`, for Caddy, the one proxy in front of wilco. With a load balancer in front of the server as well, raise it in `compose.yml` and tell Caddy to trust the load balancer too (`trusted_proxies` in the Caddyfile's global options), or every person shows as the load balancer's address. See [Run behind a proxy and on the internet](proxy-and-internet.md).

## Mail

The team's sign-in by email sends sign-in links and invitations. Customer Service sends customers their sign-in link, "The team replied" and "Your request is solved". wilco sends them through an SMTP server you give it in `SMTP_URL`; it does not run one. Without it neither can be switched on, and everything else works as before.

1. **Pick a sending service.** Do not run a mail server of your own: mail from a new server mostly lands in spam. Any service that gives you an SMTP address works: a service made for an application's mail, your cloud's own (on Azure, Azure Communication Services Email), or your company's mail if it lets an application send (Google Workspace's SMTP relay, for example).
2. **Send from a domain the service has checked.** A subdomain of its own, such as `support@mail.example.com`, leaves your company's mail records as they are. Add the records the service gives you to your DNS (the domain check, SPF and DKIM), or the mail lands in spam.
3. **Put it in `.env`** and run `docker compose up -d`:
   ```sh
   SMTP_URL=smtps://<user>:<password>@<host>:465
   MAIL_FROM=Support <support@mail.example.com>
   ```
   Use `smtp://<user>:<password>@<host>:587` for a server that starts TLS on port 587. Write `@`, `/`, `:` and `#` in the user or the password as `%40`, `%2F`, `%3A` and `%23`.
4. **Try it.** With `EMAIL_SIGN_IN=true`, ask for a link on the sign-in page with the address in `OWNER_EMAIL` and see that it arrives. For Customer Service, under Organisation › Customers, add a test company and an address of yours that is not a team member's, open `/support`, ask for a link and see that it arrives. When a mail cannot be sent, wilco tries again for a while, then **Customers** tells Owners and Admins "Some emails could not be sent.". When no mail comes, look in the log: `docker compose logs app` has a line `mail not sent` with the reason for each failed try.

On Azure, Communication Services Email sends through `smtp.azurecomm.net` on port 587. Link your checked domain to the Communication Services resource, give a Microsoft Entra application the role Communication and Email Service Owner on it, and add an SMTP username under the resource's **SMTP Usernames**: the user is that name and the password is the application's client secret. A client secret ends on the date it was given: renew it before then, or the mail stops that day. See Microsoft's [SMTP authentication](https://learn.microsoft.com/en-us/azure/communication-services/quickstarts/email/send-email-smtp/smtp-authentication).

## Upgrade

1. Back up first. See [Back up, restore and upgrade](backups-and-upgrades.md).
2. In the install's folder, get the new image and start it:

   ```sh
   docker compose pull
   docker compose up -d --wait
   ```

The migrations run before the new wilco starts: `app` waits until `migrate` has finished.

The tag in `WILCO_IMAGE` decides what `pull` takes:

- `ghcr.io/kl0sin/wilco:0.3`, the default, takes every patch release of 0.3 (0.3.1, 0.3.2). A patch release never asks you for a step.
- For a new minor version, change the tag in `.env`, for example to `0.3`, then pull and start as above. Read that version's part of the [changelog](../../CHANGELOG.md) first: a step it asks for comes first under the version.
- To stay on exactly one version, use the full number, such as `0.3.0`.

wilco tells you of a new release itself: Owners and Admins see a line such as "wilco 0.1.2 is out" in the sidebar, which leads to **wilco version** in the organisation's Settings with the steps. When `WILCO_IMAGE` names a full version, the steps say which tag to change it to, since a pull alone gets nothing new. It asks GitHub once a day; `WILCO_UPDATE_CHECK=false` in `.env` turns that off; an install made from 0.1.0's files first adds it to `compose.yml`, as [Updates](proxy-and-internet.md#updates) says, with what the check sends. To hear of a release by email too, open the repository on GitHub and choose **Watch** › **Custom** › **Releases**.

## Back up and restore

Follow [Back up, restore and upgrade](backups-and-upgrades.md), in the install's folder. The compose project's name is the folder's name (`wilco` with the commands above), so the files volume is `wilco_files`.

## If it does not start

| You see                                                  | Do this                                                                                                   |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `required variable … is missing a value`                 | Fill in that value in `.env`.                                                                             |
| `docker compose logs app` shows lines such as `OWNER_EMAIL: …` | Each line names a setting and what is wrong with it. Fix it in `.env` and run `docker compose up -d --wait` again. |
| `migrate` or `app` logs `password authentication failed` | The role passwords in `.env` changed after the first start: put the first ones back. Or the first start could not set up the database (`docker compose logs db` says why): on a new install with no data yet, `docker compose down -v` and start again. |
| `docker compose logs app` shows `getaddrinfo ENOTFOUND …` or `Invalid URL` | A role password has a character a `postgres://` address cannot hold. On a new install with no data yet: `docker compose down -v`, put `openssl rand -hex 32` passwords in `.env`, and start again. |
| The browser cannot reach the domain                      | Check that the domain points at the server and that ports 80 and 443 are open. `docker compose logs caddy` says why a certificate failed. |
