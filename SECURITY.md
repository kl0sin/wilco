# Security

## Report a vulnerability

Please report a vulnerability privately, never in a public issue, pull request or discussion.

Use GitHub's private vulnerability reporting: open the repository's **Security** tab and choose **Report a vulnerability**. Only the maintainers see the report. Say what is affected, how to reproduce it, and what an attacker gains. A proof of concept against your own install, with invented data, helps most.

We answer as soon as we can, keep you told while we fix it, and credit you in the advisory unless you ask us not to. Please give us a reasonable time to release a fix before you publish anything.

## Supported versions

The latest release is supported: a fix comes as a patch release of it (0.1.1 after 0.1.0) and in its image. Older releases get no fixes, so upgrade to the latest.

## In scope

- The API (`apps/api`) and the web app (`apps/web`): sign-in, sessions, roles and who sees what, private projects, files and their links, the audit log, the GitHub connection and its webhooks.
- The MCP server at `/mcp` and `/mcp/oauth`: an assistant's sign-in and consent, tokens, and anything that lets a connection read or change more than its person, its access or its projects allow.
- The Claude Desktop add-on and the Claude Code plugins in `plugins/`.
- The container image and the guidance in [Run wilco yourself](docs/self-host/README.md), where following it leaves an install open.

## Not in scope

- The development setup: `docker compose up` from the repository has example passwords and a sign-in without proof on purpose, reachable only from your own computer. [Install wilco](docs/self-host/install.md) says what a real install changes, and the API refuses to start in production with the development sign-in on.
- What is documented as a limit in [Known limits](docs/self-host/known-limits.md), such as download and upload links that work for 10 minutes without signing in.
- An assistant following instructions written in an issue, as long as it stays within what its connection allows. wilco tells assistants to treat issue text as data; it cannot make them.
- Vulnerabilities in the packages wilco uses: report them to their projects. Do tell us when one makes wilco exploitable.

## Harden your install

- [Install wilco](docs/self-host/install.md), and in particular "Make it a real install": the secrets, the database roles and what to change from the development setup.
- [Settings](docs/self-host/settings.md): every setting, and what the API refuses to start with.
- [Run behind a proxy and on the internet](docs/self-host/proxy-and-internet.md): TLS, `TRUSTED_PROXIES`, the `Host` header, assistants' sign-in, and rate limits.
- [Set up sign-in](docs/self-host/sign-in.md): who gets in and who becomes Owner.
