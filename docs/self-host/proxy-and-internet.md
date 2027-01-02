# Run behind a proxy and on the internet

<!-- also: update check, new version, releases, reverse proxy, nginx, Caddy, Traefik, Cloudflare, CDN, HTTPS, TLS, domain, TRUSTED_PROXIES, webhooks, GitHub webhooks, rate limit, public internet, claude.ai -->

A public install sits behind a reverse proxy that ends TLS. [Install on a server](install-on-a-server.md) puts Caddy there for you; the development compose file publishes its ports on loopback only.

## Behind a proxy

1. Pass the original `Host` header to wilco (nginx: `proxy_set_header Host $host;`). `/mcp` accepts only the hostname of `WILCO_BASE_URL`.
2. Pass `X-Forwarded-For`.
3. Set `TRUSTED_PROXIES` to the proxies really in front of the API: a hop count, or a list such as `loopback, 10.0.0.0/8`.

The client address in the audit log, for the sign-in rate limit and for the failed-token limit of `/mcp` is taken from `X-Forwarded-For` only through those proxies.

With an `https` `WILCO_BASE_URL`, wilco sends `Strict-Transport-Security: max-age=31536000` (HSTS): for a year, browsers that saw it open the host over `https` only, even when `http://` is typed. Serve the host over `https` for good before you set an `https` address, and leave the header to wilco (a proxy that adds its own sends it twice).

| If `TRUSTED_PROXIES` is                     | Then                                                                                                     |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Unset, behind a proxy                       | Every audit entry shows the proxy's address, and the rate limits count everyone as one address.          |
| A hop count larger than the real proxies    | A client chooses its own address through `X-Forwarded-For`.                                             |
| A hop count with no proxy in front          | wilco trusts a forged `X-Forwarded-For`.                                                                 |

## Live updates

Each visible tab keeps one stream open on `GET /api/v1/live` (Server-Sent Events), so another person's or an assistant's change shows without a reload.

- nginx needs nothing more: wilco sends `X-Accel-Buffering: no` and a comment line every 25 seconds, inside nginx's default `proxy_read_timeout` of 60 seconds. Caddy flushes an event stream at once. Cloudflare needs nothing either.
- Each API process holds one database connection of its own for `LISTEN`. `DATABASE_URL` must reach PostgreSQL directly or through a pooler in session mode: PgBouncer in transaction mode (`pool_mode=transaction`) breaks `LISTEN`, and pages then change only when they are read again.
- A proxy that refuses the stream, or holds its events back, costs only the live part: pages are read again each time you come back to the tab, as before live updates.
- Over plain HTTP/1.1 a browser opens at most six connections to one address, and each visible wilco tab takes one. Behind Caddy with TLS everything goes over HTTP/2, where this limit does not apply.

## Behind Cloudflare

The simplest is to set the domain's record to **DNS only** (the grey cloud): people reach your server directly and the install works as [Install on a server](install-on-a-server.md) describes.

With Cloudflare's proxy on (the orange cloud), Cloudflare is one more proxy in front:

- Set SSL/TLS to **Full (strict)**. Flexible sends Cloudflare's traffic to your server over plain `http`, and the browser and wilco disagree about the address.
- Every person shows as one of Cloudflare's addresses, in the audit log and in the rate limits, until Caddy trusts Cloudflare: list [Cloudflare's address ranges](https://www.cloudflare.com/ips/) in `trusted_proxies` in the Caddyfile's global options and raise `TRUSTED_PROXIES` in `compose.yml` to `2`.

## Let assistants sign in

Assistants connect to `<WILCO_BASE_URL>/mcp/oauth` (sign-in in the browser) or `<WILCO_BASE_URL>/mcp` (a token). How people connect is in the guide: [Connect Claude or another assistant](../guide/assistants/connect-an-assistant.md).

- Sign-in in the browser works where the address is `https://`, or `http://localhost` or another loopback address. On a plain `http://` address that is not loopback (such as `http://wilco.lan`) clients refuse to sign in, so the page offers only tokens.
- `/mcp` takes only a bearer token in the `Authorization` header, never a session cookie, and a token works nowhere else. A bearer token on `/api/v1` is refused.
- An assistant that signs in either registers with wilco, which works on every install, or names itself by an `https` address that wilco fetches its details from (Client ID Metadata Documents, which Claude Code, claude.ai and VS Code prefer). The second needs wilco to reach the internet, so it is on only where `WILCO_MCP_CIMD` is `true`, by default where `WILCO_PUBLIC` is. Where it is on and wilco cannot get out, sign-in ends on "This sign-in link is not valid" and the log says `oauth client document refused`: set `WILCO_MCP_CIMD=false`. wilco fetches only public addresses, with no redirects, at most 5 KB within 5 s. It connects to them itself on port 443 and never through a forward proxy, even with `NODE_USE_ENV_PROXY` and `HTTPS_PROXY` set, so an install whose only way out is a forward proxy sets `WILCO_MCP_CIMD=false`.
- The Claude Desktop add-on (`<WILCO_BASE_URL>/connect/wilco.mcpb`, about 2 MB) is made for your install's address when the API starts. It holds no secret, so its address needs no sign-in. It is the `mcp-remote` bridge pinned in `apps/api/mcpb/`.

## Let Claude reach wilco from the internet

claude.ai, and Claude Desktop's own connectors, connect from Anthropic's servers. They reach wilco only when it is on the internet over `https`.

1. Make wilco reachable from the internet at its `https` `WILCO_BASE_URL`.
2. Set `WILCO_PUBLIC=true`.

"Connect your assistant" then offers **Add to Claude**, which opens claude.ai's dialog filled in. The connection then works in Claude Desktop, on claude.ai and in the Claude app. wilco cannot tell a public `https` address from one behind a VPN, so it never guesses: without the setting the page offers the add-on for Claude Desktop and says why claude.ai cannot connect.

## Let GitHub send webhooks

Once the organisation connects GitHub (**Organisation › GitHub**), GitHub sends its events to `<WILCO_BASE_URL>/api/v1/code/github/webhook`. That address must be reachable by GitHub over `https`.

wilco also calls GitHub's API (`GITHUB_API_URL`) with the App's own credentials: to finish creating the App, for the installation's tokens and its repositories, and, each time an Owner or Admin opens **Organisation › GitHub**, for the App's recent webhook deliveries. A server that cannot reach it says there "GitHub did not answer, so its deliveries cannot be shown now."

- Only github.com is supported (`GITHUB_URL`, `GITHUB_API_URL`). GitLab and Bitbucket are not.
- One organisation connects one GitHub App.
- The App subscribes to `push`, `pull_request` and `pull_request_review`, with the permissions it already has. A review given ends "waits for … review" on an issue's Code section at once. An App made before this version does not send reviews: its owner ticks **Pull request review** under **Subscribe to events** in the App's settings on GitHub (the App stays as it is, and needs no new permission). Until then a request to review ends at the pull request's next event, as before; **Organisation › GitHub** does not mind either way.
- A webhook missed while wilco was unreachable is not fetched again. GitHub keeps deliveries three days for a manual redelivery.
- Changing `BETTER_AUTH_SECRET` means connecting GitHub again: it seals the App's private key and secrets.

How an organisation Owner or Admin connects GitHub is in the guide: [Connect GitHub and set environments](../guide/admin/connect-github-and-environments.md).

## Updates

wilco tells Owners and Admins when a newer release is out. To know, the API asks GitHub once a day, shortly after it starts and then every 24 hours: one `GET https://api.github.com/repos/kl0sin/wilco/releases?per_page=30`, with no token and no cookie. GitHub sees the server's address, and the request carries nothing about your install but its version, in the `User-Agent` header (`wilco/0.3.0`). Unlike the client documents above, it goes through a forward proxy where `NODE_USE_ENV_PROXY` and `HTTPS_PROXY` are set. It reads at most 1 MB within 5 s and keeps the answer in memory only. A failed check (no way out, GitHub's rate limit) writes one warning line, `update check failed`, keeps the last answer and tries again the next day; wilco works the same either way. It tells only of published releases named `vX.Y.Z`, never of a draft or a pre-release, and of a patch in the running line (0.2.1 on 0.2.0) before a newer line (0.3.0).

It is on unless `WILCO_UPDATE_CHECK` is `false`. An install that cannot reach `api.github.com` logs one `update check failed` line a day; set `WILCO_UPDATE_CHECK=false` there. The `compose.yml` of 0.1.0's `deploy/` folder does not pass that setting on: an install made from it adds `WILCO_UPDATE_CHECK: ${WILCO_UPDATE_CHECK:-true}` under the `app` service's `environment`, or takes the newer `compose.yml`. The same holds for `WILCO_IMAGE: ${WILCO_IMAGE:-ghcr.io/kl0sin/wilco:0.1}`, by which wilco knows an image pinned to a full version and says to change its tag before the pull; without it the steps say to change a full version first, in case. Only an image of a release asks: a build of your own, or the `main` image, never does.

## Rate limits and request sizes

| What                         | Limit                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------- |
| Google sign-in starts        | 20 per 10 seconds per client address                                                        |
| Requests for a sign-in link | 20 per 10 seconds per client address (5 a minute while `EMAIL_SIGN_IN` is off), and 60 an hour; 5 links an hour to one mail address for each client address, 20 in all |
| `/mcp` per token             | 300 requests or 300 tool calls a minute (each call of a batch counts), then 429             |
| Failed tokens on `/mcp`      | 30 from one address in 10 minutes, then 429                                                 |
| A request to `/mcp`          | 512 kB                                                                                      |
| A request to `/api/v1`       | 100 kB (a file upload takes up to `ATTACHMENT_MAX_MB`)                                      |
| A request to `/api/auth`     | 16 kB, answered with a JSON 413 before Better Auth reads it                                 |
| Web sessions                 | No limit                                                                                    |

Every bad token on `/mcp` (missing, malformed, unknown, revoked, expired, or of a disabled person) gets the same 401, which names the connect page. The failed-token limit keeps log noise and lookups down; a token is protected by its 256 random bits.

The limits are kept in memory, per process: two API processes count separately. The `/mcp` limit counts in fixed windows, so a client that sends at the end of one window and the start of the next can make up to twice the limit within one window's length.
