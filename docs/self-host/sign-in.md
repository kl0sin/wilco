# Set up sign-in

<!-- also: login, log in, Google sign-in, OAuth, SSO, authentication, Owner, roles, sessions, invite, invitation, Gmail, personal account, consent screen -->

People sign in with Google, or with the development sign-in where it is on. There are no passwords. Better Auth runs inside the API at `/api/auth`.

## Google

1. In the Google Cloud console, create an OAuth client of type "Web application".
2. Give it the authorised redirect URI `<WILCO_BASE_URL>/api/auth/callback/google`, for example `https://wilco.example.com/api/auth/callback/google`.
3. Put its client id in `GOOGLE_CLIENT_ID` and its secret in `GOOGLE_CLIENT_SECRET`.
4. If your people have Google Workspace accounts, put your Workspace domains in `ALLOWED_EMAIL_DOMAINS`. Leave it empty to let people in by invitation only.
5. Set the OAuth consent screen's user type. **Internal** lets in only your own Workspace's accounts, whatever wilco allows. To let in anyone outside it, such as a Gmail account you invite, choose **External** and publish the app (**In production**). With only the basic scopes wilco asks for (`openid`, `email`, `profile`), Google asks for no app verification.

wilco keeps no Google token after sign-in. A refused attempt is logged with Google's hosted domain if it sent one, never with the address.

A person is tied to the Google account they first signed in with. Another Google account with the same address, such as one made after the first was deleted and its address given out again, is refused (`account_not_linked`, logged without the address), so it never takes over the old person and their role. The app has no way yet to move a person to a new Google account. An address first used through the development sign-in cannot sign in with Google either.

## Who gets in

At every Google sign-in, a person gets in when one of these holds, and is refused otherwise ("This Google account has no access to this wilco. Ask an Owner or Admin to invite it."):

1. **An allowed domain**: Google says the account belongs to a Google Workspace domain listed in `ALLOWED_EMAIL_DOMAINS` (the hosted-domain claim). An address that only ends with an allowed domain is not enough: a personal Google account made on it is refused.
2. **An invitation**: an Owner or Admin invited the address, Google says the address is verified, and the person has not joined yet. This works for any Google account: `@gmail.com`, a Workspace domain, or another domain with a Google account made on it.
3. **Joined by invitation**: a person whose invitation was used keeps getting in, whatever the domains say. An Owner or Admin stops them by disabling them.
4. **The named owner, with no domains set**: `ALLOWED_EMAIL_DOMAINS` is empty and the verified address is the one in `OWNER_EMAIL`. This is how a team with no Workspace gets its first Owner. With domains set, the named owner gets in by their domain only.

Removing a domain from `ALLOWED_EMAIL_DOMAINS` locks out the people who came by it (rule 1), unless they joined by an invitation (rule 3). To move from domains to invitations, invite your people first, or keep the domain.

### Invitations

An Owner or Admin invites a person by their address and gives them an organisation role: Member or Admin, or Owner when an Owner invites. No email is sent and no link is made: tell the person to sign in with Google. At their first sign-in they join with the invited role, and the invitation is used. An Owner or Admin can cancel an open invitation; an Admin cannot invite an Owner or cancel an Owner's invitation. An invitation gives no project: projects are given on the project's **Members** page after the first sign-in. See [Manage people and organisation roles](../guide/admin/manage-people.md).

wilco matches an invitation (and `OWNER_EMAIL`) on the address, not on the text as typed: letter case and spaces around it do not count, and for `gmail.com` and `googlemail.com` neither do dots before the `@` (`Jan.Kowalski@gmail.com` and `jankowalski@gmail.com` are one address, as Google treats them). Nothing else is stripped: `jan+wilco@gmail.com` is another address. Only plain ASCII addresses can be matched.

The invitations API, for Owners and Admins: `GET /api/v1/invitations` (the open invitations and the allowed domains), `POST /api/v1/invitations` with `{"email": "...", "role": "Member"}`, and `DELETE /api/v1/invitations/:id`. A new invitation is refused with `already_member` when the address belongs to a person in wilco (`disabled_member` when they are disabled: enable them instead), and with `already_invited` when an open invitation holds it. The audit log records an invitation by its id and role, never by its address.

## Roles at the first sign-in

- Everyone from an allowed domain becomes a Member of the organisation at their first sign-in, unless an invitation gives them another role.
- An invited person gets the invitation's role.
- The person named in `OWNER_EMAIL` becomes Owner at their first sign-in on a new organisation. If another active Owner exists by then, they become a Member.
- `OWNER_EMAIL` is raised to Owner again at a later sign-in only when the organisation has no active Owner. An Owner can demote them while another active Owner exists, and the demotion stands.
- When every Owner has been disabled or demoted, signing in as the `OWNER_EMAIL` person is the way back in, as long as that person is not disabled and still gets in by the rules above.
- A disabled person cannot sign in again. Disabling a person ends their sessions at once.
- Nobody can disable themselves, and the organisation always keeps at least one active Owner.

Owners and Admins change organisation roles, and disable and enable people, on **People** in the sidebar. What each role may do is in the guide: [Manage people and organisation roles](../guide/admin/manage-people.md) and [Who sees what](../guide/admin/who-sees-what.md).

A change of a role or a person, and a sign-out, must come from the origin of `WILCO_BASE_URL`. The people API is `GET /api/v1/users`, `GET /api/v1/users/:id/projects`, `PATCH /api/v1/users/:id/role`, `POST /api/v1/users/:id/disable` and `POST /api/v1/users/:id/enable`. For Owners and Admins, `GET /api/v1/users` also gives when each person was last seen, their most recent assistant, their projects and the day they joined, and `GET /api/v1/users/:id/projects` lists a person's projects with their role in each (archived projects and Ideas boards left out). Members get neither.

## Customers

Customers of the organisation sign in to the support portal at `/support` with a link by email; team members keep Google. A customer is a person an Owner or Admin added under Organisation › Customers, and only such a person, not disabled, in a company that is not archived, gets a link. The page answers every address the same way, so it never tells a stranger whose address it is. The link works once, for 15 minutes, and opens a page whose button starts the session, so a mail scanner that opens links cannot use it up. At most five links an hour go to one address. A customer's session lasts 30 days and reaches only the portal. Sending the links needs `SMTP_URL` and `MAIL_FROM` (see [Settings](settings.md)); without them the portal's sign-in page says "We cannot email you a link yet." and takes no address. A team member's address never gets a link, and a customer's address cannot sign in to the team.

The routes are `POST /api/auth/sign-in/magic-link` (`{"email": "..."}`, always `{"status": true}`) and `POST /api/v1/portal/sign-in` (`{"token": "..."}`, from wilco's own origin), which answers 400 `link_expired` for a used, unknown or expired link and 403 `cannot_sign_in` for a person who may not sign in.

## The development sign-in

`DEV_SIGN_IN=true` adds `POST /api/auth/dev/sign-in`, which takes `{"email": "...", "name": "..."}` and signs that person in without any proof, for any name. A stored customer's address signs in as that customer. The same rules decide who gets in, with the address's domain standing in for Google's hosted domain and the address taken as verified: an address in an allowed domain, an invited address, or the named owner. The sign-in page then shows a form for it. It is for local work and automated tests.

`docker compose up` has it on, with `anna@example.com` as Owner. The API refuses to start with it when `NODE_ENV=production`, and unless `WILCO_BASE_URL` is `http` on `localhost`, `127.0.0.1` or `[::1]`, because it lets anyone in an allowed domain sign in as anyone.

## Sessions

- A session that is used stays signed in. Each day it is used, it is renewed for seven more days.
- A session not used for seven days ends. Since it is renewed at most once a day, it can end up to a day sooner.
- A session ends 30 days after its sign-in at the latest, however often it is used. The person then signs in again.
- When a session ends while the app is open, the next request sends the person to the sign-in page and back to the same page afterwards. A description or a comment being written is kept in the tab; other unsaved input is lost (see [Known limits](known-limits.md#sessions-and-unsaved-work)).
- Google sign-in starts are limited to 20 per 10 seconds per client address, kept in memory per process. Behind a proxy, set `TRUSTED_PROXIES`, or everyone counts as one address. See [Run behind a proxy and on the internet](proxy-and-internet.md).
