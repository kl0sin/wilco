# wilco: the update notice

Status: the server side is built (branch `feat/update-notice`, 2026-12-09). The web follows the owner's choice, option B (below).

## Why

The first real company runs wilco `0.1`. Today it hears of a new release only by watching GitHub, so a patch with a fix can sit unused for weeks. wilco should tell the people who can upgrade it, its Owners and Admins, that a newer release is out, and whether it is a patch (pull the image and start again) or a new minor line (change the tag first, and read the changelog's step).

Before this, wilco did not know its own version at run time and never looked for releases.

## Its own version

- The publish job of `.github/workflows/image.yml` passes the release version, without its `v` (`0.1.1`), as the build arg `WILCO_VERSION`; a manual run from main passes `main`. The pull-request build passes nothing.
- The `Dockerfile` sets it as the env var `WILCO_VERSION` in the final stage, default `dev`, so every local, development and e2e build is `dev`.
- The API reads it in its config (`version`). Nobody sets it by hand.

## The check

- It runs only when the version is a plain `X.Y.Z` and `WILCO_UPDATE_CHECK` is on. The setting is on by default (owner's controller, 2026-12-09): an install that pulls its image from GHCR can reach the internet, and the first company install runs with `WILCO_PUBLIC=false` and an 0.1.0 compose file that does not pass the new setting, so a default that followed `WILCO_PUBLIC` would never tell it. An install with no way out logs one warning a day and sets `false`.
- Ten seconds after start and then every 24 hours, the API sends one `GET https://api.github.com/repos/kl0sin/wilco/releases?per_page=30`, with no token, `Accept: application/vnd.github+json` and `User-Agent: wilco/<version>`, within 5 s, reading at most 1 MB. Always github.com: `GITHUB_API_URL` is where an organisation's own code is, not where wilco is released.
- Drafts, pre-releases and tags that are not `vX.Y.Z` are passed over. Of the rest, compared as numbers, the newest is the highest version in the running `X.Y` line above the running one (a `patch`), or, when there is none, the highest in a newer line (a `minor`; a new major counts as `minor` too: it is a new line). A patch comes first (owner's controller after review, 2026-12-09): an install on 0.1.1 hears of 0.1.2 even when 0.2.0 is out, since pulling is the cheap step, and of 0.2.0 once it runs 0.1.2.
- The answer is kept in memory only: no table, no migration. A restart asks again.
- A failure (offline, a 403 from GitHub's rate limit, an answer that is not a list of releases, over 1 MB) writes one warning line, `update check failed` with the reason and no stack, keeps the last good answer and tries again at the next interval. Never two requests at once, never at request time. Start-up and the endpoint never wait on GitHub.
- `apps/api/src/organisation/update-check.ts`; the specs replace its fetch and clock, so they need no timer and no network.

Why 1 MB and not 64 KB: one release on GitHub's list carries its notes and its author, about 6 KB (0.1.0's is 6.5 KB), so a page of 30 is about 200 KB and a 64 KB cap would break the check for good after about ten releases. The cap is 1 MB.

## The endpoint

`GET /api/v1/organisation/version`, for organisation Owners and Admins:

```json
{
  "current": "0.1.1",
  "checkedAt": "2026-12-10T06:00:00.000Z",
  "newest": {
    "version": "0.2.0",
    "url": "https://github.com/kl0sin/wilco/releases/tag/v0.2.0",
    "publishedAt": "2026-12-09T08:00:00Z",
    "kind": "minor"
  }
}
```

- `checkedAt` is the last check that succeeded, or null.
- `newest` is null when this is the newest release, when the check is off, or when no check has succeeded yet.
- The `url` is built by wilco from the version, not taken from GitHub's answer.
- A Member gets 403 `forbidden`, as from the organisation's other Owner and Admin routes; no session, 401. `Cache-Control: no-store`, as all of `/api/v1`.
- The schema is `wilcoVersionSchema` in `packages/contracts/src/settings.ts`.

## Privacy

One GET a day to api.github.com, which learns the install's address and its version and nothing else. One setting, `WILCO_UPDATE_CHECK=false`, turns it off. `docs/self-host/proxy-and-internet.md` ("Updates") says this to the people who run wilco.

## Not done

- No update button. Updating from the app needs the Docker socket inside the container, which is root on the host.
- No notice for pre-releases.
- No count of releases behind, no list of what changed: the link goes to the release on GitHub.

## The web

The owner chose option B of the prototype (`.superpowers/prototypes/update-notice/`, 2026-12-09): a section in the organisation's Settings and a quiet line in the sidebar. Only organisation Owners and Admins see either; a Member sees nothing and the web never asks for the version as a Member. The prototype's shots are the look to match.

**The section.** On the organisation's Settings, General page, below General: the heading "wilco version" (the page's section heading) over one card, in three states:

- A patch is out: "wilco 0.1.2 is out." with "What changed" (the release's `url`, a new tab); under it in quiet text "This is 0.1.1. Checked today at 09:12" (the time of `checkedAt` in the viewer's words); then "To update, run these in the install's folder." with "Back up first" (the public page `https://kl0sin.github.io/wilco/docs/self-host/backups-and-upgrades.html`, a new tab); under it in quiet text "If WILCO_IMAGE in .env names a full version such as 0.1.1, change it to 0.1.2 first." (the running and the newest version: an install pinned to a full version, as `deploy/.env.example` allows, gets nothing from a pull); and the code block with `docker compose pull` and `docker compose up -d --wait`.
- A new minor is out: "wilco 0.2.0 is out." with "Read what to do first" (the release's `url`); the same quiet line; then "Change the image tag in .env from 0.1 to 0.2, then pull and start." (the lines from the running and the newest version).
- An install pinned to a full version (added 2026-12-10): `deploy/compose.yml` hands `WILCO_IMAGE` to the app, and the API answers `pinned: true` when it ends in `:X.Y.Z`. A patch then says first "Change the image tag in .env from 0.1.1 to 0.1.2 first." (a pull alone would get nothing), then, as above, "To update, run these in the install's folder." with "Back up first" and the two commands; only the quiet line about a full version goes. A minor says its line with the whole versions: "Change the image tag in .env from 0.1.1 to 0.2.0, then pull and start." With a line tag (`0.1`) or another one, `pinned` is false and a patch has no word about a full version. Without `WILCO_IMAGE` (0.1.0's `compose.yml`) or with a bare digest, which names no version, `pinned` is left out and the section is as above, the quiet line included. A digest after a full version (`:0.1.2@sha256:…`) is pinned to that version.
- Up to date, or no check has succeeded: "This is wilco 0.1.1, the newest." with "Checked today at 09:12", or, with no check yet, "This is wilco 0.1.1." alone. The check off says nothing more.
- A `dev` or `main` version: "This is a development build of wilco." and nothing else.

**The line.** While `newest` is set, the sidebar's foot shows one row above Help, drawn exactly as Help is (the same part, height, ink and hover): the arrow-up icon and "wilco 0.1.2 is out", linking to the section. Never orange, no badge, no dot, no motion. Folded to icons it is the icon with its name as the tooltip and the accessible name. On a phone it is in the sidebar's menu like Help.

**When it asks.** The web asks once when an Owner or Admin opens the app, and again on the section; it does not poll. A failed request shows nothing in the sidebar and, on the section, the page's ordinary failed state.
