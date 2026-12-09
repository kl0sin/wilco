# wilco: the update notice

Status: the server side is built (branch `feat/update-notice`, 2026-12-09). The web waits for the owner's choice of look (below).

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
- Drafts, pre-releases and tags that are not `vX.Y.Z` are passed over. Of the rest, the highest version above the running one, compared as numbers, is the newest. It is a `patch` when it is in the running `X.Y` line, a `minor` otherwise (a new major counts as `minor` too: it is a new line).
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

The look is the owner's choice between three prototyped options (.superpowers/prototypes/update-notice/); filled in after his choice.
