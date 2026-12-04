# Run wilco yourself

These pages are for the person who installs and runs wilco. How to use wilco is in [the guide](../guide/README.md).

Read [Install wilco](install.md) first: the compose file in the repository is a development setup, and the page says what a real install changes.

- [Install wilco](install.md): Docker Compose, the two database roles, what a real install must change.
- [Settings](settings.md): every environment variable, and what the API refuses to start with.
- [Set up sign-in](sign-in.md): Google, who gets in, who becomes Owner, the development sign-in.
- [Run behind a proxy and on the internet](proxy-and-internet.md): `TRUSTED_PROXIES`, the `Host` header, Claude from the internet, GitHub webhooks, rate limits.
- [Back up, restore and upgrade](backups-and-upgrades.md): the database and the files volume, migrations.
- [The audit log](audit-log.md): what is recorded, and who can change it.
- [Known limits](known-limits.md): what wilco does not do yet.
- [Try an import from Jira](import-from-jira.md): one Jira Cloud project into a development instance.
