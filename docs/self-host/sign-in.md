# Set up sign-in

<!-- also: login, log in, Google sign-in, OAuth, SSO, authentication, Owner, roles, sessions -->

People sign in with Google, or with the development sign-in where it is on. There are no passwords. Better Auth runs inside the API at `/api/auth`.

## Google

1. In the Google Cloud console, create an OAuth client of type "Web application".
2. Give it the authorised redirect URI `<WILCO_BASE_URL>/api/auth/callback/google`, for example `https://wilco.example.com/api/auth/callback/google`.
3. Put its client id in `GOOGLE_CLIENT_ID` and its secret in `GOOGLE_CLIENT_SECRET`.
4. Put your Google Workspace domains in `ALLOWED_EMAIL_DOMAINS`.

Only accounts whose Google Workspace domain (the hosted-domain claim) is in `ALLOWED_EMAIL_DOMAINS` get in. A personal Google account is refused even when its address ends with an allowed domain. A refused attempt is logged with its domain, never its address. wilco keeps no Google token after sign-in.

A person is tied to the Google account they first signed in with. Another Google account with the same address, such as one made after the first was deleted and its address given out again, is refused (`account_not_linked`, logged without the address), so it never takes over the old person and their role. The app has no way yet to move a person to a new Google account. An address first used through the development sign-in cannot sign in with Google either.

Google sign-in has been tested only against a stubbed token endpoint, never against real Google.

## Who gets in, and with which role

- Everyone from an allowed domain becomes a Member of the organisation at their first sign-in.
- The person named in `OWNER_EMAIL` becomes Owner at their first sign-in on a new organisation. If another active Owner exists by then, they become a Member.
- `OWNER_EMAIL` is raised to Owner again at a later sign-in only when the organisation has no active Owner. An Owner can demote them while another active Owner exists, and the demotion stands.
- When every Owner has been disabled or demoted, signing in as the `OWNER_EMAIL` person is the way back in, as long as that person is not disabled and their domain is still allowed.
- A disabled person cannot sign in again. Disabling a person ends their sessions at once.
- Nobody can disable themselves, and the organisation always keeps at least one active Owner.

Owners and Admins change organisation roles, and disable and enable people, on **People** in the sidebar. What each role may do is in the guide: [Manage people and organisation roles](../guide/admin/manage-people.md) and [Who sees what](../guide/admin/who-sees-what.md).

A change of a role or a person, and a sign-out, must come from the origin of `WILCO_BASE_URL`. The people API is `GET /api/v1/users`, `GET /api/v1/users/:id/projects`, `PATCH /api/v1/users/:id/role`, `POST /api/v1/users/:id/disable` and `POST /api/v1/users/:id/enable`. For Owners and Admins, `GET /api/v1/users` also gives when each person was last seen, their most recent assistant, their projects and the day they joined, and `GET /api/v1/users/:id/projects` lists a person's projects with their role in each (archived projects and Ideas boards left out). Members get neither.

## The development sign-in

`DEV_SIGN_IN=true` adds `POST /api/auth/dev/sign-in`, which takes `{"email": "...", "name": "..."}` and signs that person in without any proof, for any name and any address in an allowed domain. The sign-in page then shows a form for it. It is for local work and automated tests.

`docker compose up` has it on, with `anna@example.com` as Owner. The API refuses to start with it when `NODE_ENV=production`, and unless `WILCO_BASE_URL` is `http` on `localhost`, `127.0.0.1` or `[::1]`, because it lets anyone in an allowed domain sign in as anyone.

## Sessions

- A session that is used stays signed in. Each day it is used, it is renewed for seven more days.
- A session not used for seven days ends. Since it is renewed at most once a day, it can end up to a day sooner.
- A session ends 30 days after its sign-in at the latest, however often it is used. The person then signs in again.
- When a session ends while the app is open, the next request sends the person to the sign-in page and back to the same page afterwards. A description or a comment being written is kept in the tab; other unsaved input is lost (see [Known limits](known-limits.md#sessions-and-unsaved-work)).
- Google sign-in starts are limited to 20 per 10 seconds per client address, kept in memory per process. Behind a proxy, set `TRUSTED_PROXIES`, or everyone counts as one address. See [Run behind a proxy and on the internet](proxy-and-internet.md).
