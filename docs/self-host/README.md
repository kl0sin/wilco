# Run wilco yourself

These pages are for the person who installs and runs wilco. How to use wilco is in [the guide](../guide/README.md).

To try wilco on your computer, start with [Install wilco](install.md), whose compose file is a development setup. For a real install, follow [Install wilco on a server](install-on-a-server.md), which runs the published image behind https.

- [Install wilco](install.md): Docker Compose, the two database roles, what a real install must change.
- [Install wilco on a server](install-on-a-server.md): the published image, https with Caddy, one `.env` file, upgrades with `docker compose pull`.
- [Settings](settings.md): every environment variable, and what the API refuses to start with.
- [Set up sign-in](sign-in.md): a link by email, Google, who gets in, invitations, who becomes Owner, the development sign-in.
- [Run behind a proxy and on the internet](proxy-and-internet.md): `TRUSTED_PROXIES`, the `Host` header, Claude from the internet, GitHub webhooks, the update check, rate limits.
- [Back up, restore and upgrade](backups-and-upgrades.md): the database and the files volume, migrations.
- [The audit log](audit-log.md): what is recorded, and who can change it.
- [Known limits](known-limits.md): what wilco does not do yet.
- [Try an import from Jira](import-from-jira.md): one Jira Cloud project into a development instance.
