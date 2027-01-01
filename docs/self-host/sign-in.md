# Set up sign-in

<!-- also: login, log in, Google sign-in, email link, magic link, sign in without Google, OAuth, SSO, authentication, Owner, roles, sessions, invite, invitation, Gmail, personal account, consent screen -->

People sign in with a link by email, with Google, or with both; each is on when you set it. The development sign-in is for local work only. There are no passwords. Better Auth runs inside the API at `/api/auth`.

## A link by email

Set `EMAIL_SIGN_IN=true` with `SMTP_URL` and `MAIL_FROM` ([Settings](settings.md)), and start wilco again. It needs no Google account and no Workspace. Without the two mail settings wilco refuses to start and says so.

It is a switch of its own: an install that sends Customer Service's mail keeps Google as its team's only way in until you set it. [Mail](install-on-a-server.md#mail) says how to choose a sending service.

1. A person types their address on the sign-in page and clicks **Email me a link**. The page says the same whatever the address, so it never tells a stranger who is in your wilco.
2. wilco mails a link only to an address that may get in ([Who gets in](#who-gets-in)). An address that may not gets no mail; the audit log says so, without the address.
3. The link opens a page with one button. The session starts only when they click it, so a mail scanner that opens links cannot use one up. Somebody new also types their name there.

A link works once, for 15 minutes. The rules are checked again at the click: an invitation cancelled, a domain removed or a person disabled in between lets nobody in.

An address gets at most five links an hour when they are asked for from one client address (one computer, or one office), and twenty an hour in all, so a stranger who asks for your address does not use up your own five. One client address can ask for at most sixty links an hour. Behind a proxy, set `TRUSTED_PROXIES` ([Run behind a proxy](proxy-and-internet.md)), or everyone counts as one client address and shares these. A `+tag` does not make another address here: `anna+wilco@example.com` counts as `anna@example.com`.

When no mail comes although the address may get in, look in wilco's log: each mail the server could not send leaves a line `mail not sent` with its kind and the reason, never the address or the link. wilco tries again after 2, 4 and 8 minutes, until the link has expired.

Know two things before you turn it on:

- **Whoever reads the mail gets in.** With a domain in `ALLOWED_EMAIL_DOMAINS`, anyone who can open mail at any address there can join as a Member, shared and group mailboxes such as `office@example.com` included. Never list a public mail domain, where anyone can get an address. wilco refuses to start with `gmail.com` or `googlemail.com` in the list while `EMAIL_SIGN_IN=true`; it does not know the others.
- **A mailbox given to somebody else gives them the old person's access.** Disable people who leave, under **People**, before their mailbox goes to anybody else.

A person you disabled does not come back with a `+tag`: an address of an allowed domain that differs from a stored person's only by its `+tag` gets no link, unless you invite that very address. wilco cannot recognise other aliases of one mailbox, such as `tom.r@` beside `tom@`: when you disable somebody, close their aliases in your mail service too.

The routes are `POST /api/auth/sign-in/magic-link` (`{"email": "..."}`, always `{"status": true}`) and `POST /api/v1/sign-in/link` (`{"token": "...", "as": "...", "name": "..."}`, from wilco's own origin). The second answers 204 with the session's cookie, 400 `link_expired` for a used, unknown or expired link or when `as`, the address the page shows, is not the link's (the link still works), 400 `name_required` for somebody new without a name (the link still works), 403 `cannot_sign_in` for an address that may not get in now, and 404 while `EMAIL_SIGN_IN` is off.

### Both on

The sign-in page offers the link first, then **Continue with Google**. A person who first came with Google can use either. A person who first came by a link keeps using links: Google is refused for them with "This address signs in with a link by email.", since wilco does not join two accounts.

**Before you turn links off again**, know who would be locked out: everybody who first came by a link. Google is refused for them with "This address is tied to another way to sign in. Ask whoever runs your wilco.", and wilco has no way yet to move them to a Google account. Links already sent stop working too. Setting `EMAIL_SIGN_IN=true` again lets them back in.

If Google had not verified a person's address when they first came, a link lets them in by their domain or as somebody who joined before, never by an invitation or as the named owner. wilco keeps their Google account as it was.

## Google

1. In the Google Cloud console, create an OAuth client of type "Web application".
2. Give it the authorised redirect URI `<WILCO_BASE_URL>/api/auth/callback/google`, for example `https://wilco.example.com/api/auth/callback/google`.
3. Put its client id in `GOOGLE_CLIENT_ID` and its secret in `GOOGLE_CLIENT_SECRET`.
4. If your people have Google Workspace accounts, put your Workspace domains in `ALLOWED_EMAIL_DOMAINS`. Leave it empty to let people in by invitation only.
5. Set the OAuth consent screen's user type. **Internal** lets in only your own Workspace's accounts, whatever wilco allows. To let in anyone outside it, such as a Gmail account you invite, choose **External** and publish the app (**In production**). With only the basic scopes wilco asks for (`openid`, `email`, `profile`), Google asks for no app verification.

wilco keeps no Google token after sign-in. A refused attempt is logged with Google's hosted domain if it sent one, never with the address.

A person is tied to the Google account they first signed in with. Another Google account with the same address, such as one made after the first was deleted and its address given out again, is refused (`account_not_linked`, logged without the address), so it never takes over the old person and their role. The app has no way yet to move a person to a new Google account. An address first used through the development sign-in cannot sign in with Google either.

## Who gets in

At every sign-in, a person gets in when one of these holds, and is refused otherwise ("This Google account has no access to this wilco. Ask an Owner or Admin to invite it."):

1. **An allowed domain**: Google says the account belongs to a Google Workspace domain listed in `ALLOWED_EMAIL_DOMAINS` (the hosted-domain claim). With Google, an address that only ends with an allowed domain is not enough: a personal Google account made on it is refused. With a link by email the address's own domain counts, since opening the mail proves the address.
2. **An invitation**: an Owner or Admin invited the address, Google says the address is verified or the person opened a link sent to it, and the person has not joined yet. This works for any Google account (`@gmail.com`, a Workspace domain, or another domain with a Google account made on it), and with links by email for any address.
3. **Joined by invitation**: a person whose invitation was used keeps getting in, whatever the domains say. An Owner or Admin stops them by disabling them.
4. **The named owner, with no domains set**: `ALLOWED_EMAIL_DOMAINS` is empty and the verified address is the one in `OWNER_EMAIL`. This is how a team with no Workspace, or no Google at all, gets its first Owner. With domains set, the named owner gets in by their domain only.

Removing a domain from `ALLOWED_EMAIL_DOMAINS` locks out the people who came by it (rule 1), unless they joined by an invitation (rule 3). To move from domains to invitations, invite your people first, or keep the domain.

### Invitations

An Owner or Admin invites a person by their address and gives them an organisation role: Member or Admin, or Owner when an Owner invites. With `EMAIL_SIGN_IN=true`, wilco mails them an invitation whose link works once, for 7 days; after that they ask for a link on the sign-in page. Without it, no email is sent and no link is made: tell the person to sign in with Google. At their first sign-in they join with the invited role, and the invitation is used. An Owner or Admin can cancel an open invitation, which also ends its link; an Admin cannot invite an Owner or cancel an Owner's invitation. An invitation gives no project: projects are given on the project's **Members** page after the first sign-in. See [Manage people and organisation roles](../guide/admin/manage-people.md).

wilco matches an invitation (and `OWNER_EMAIL`) on the address, not on the text as typed: letter case and spaces around it do not count, and for `gmail.com` and `googlemail.com` neither do dots before the `@` (`Jan.Kowalski@gmail.com` and `jankowalski@gmail.com` are one address, as Google treats them). Nothing else is stripped: `jan+wilco@gmail.com` is another address. Only plain ASCII addresses can be matched.

The invitations API, for Owners and Admins: `GET /api/v1/invitations` (the open invitations, the allowed domains, and `mail`: whether wilco mails an invitation), `POST /api/v1/invitations` with `{"email": "...", "role": "Member"}`, and `DELETE /api/v1/invitations/:id`. A new invitation is refused with `already_member` when the address belongs to a person in wilco (`disabled_member` when they are disabled: enable them instead), and with `already_invited` when an open invitation holds it. The audit log records an invitation by its id and role, never by its address.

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

Customers of the organisation sign in to the support portal at `/support` with a link by email, whatever the team signs in with. A customer is a person an Owner or Admin added under Organisation › Customers, and only such a person, not disabled, in a company that is not archived, gets a link. The page answers every address the same way, so it never tells a stranger whose address it is. The link works once, for 15 minutes, and opens a page whose button starts the session, so a mail scanner that opens links cannot use it up. The limits are those of the team's links: five an hour to one address for one client address, twenty in all, and sixty from one client address. A customer's session lasts 30 days and reaches only the portal. Sending the links needs `SMTP_URL` and `MAIL_FROM` (see [Settings](settings.md)); without them the portal's sign-in page says "We cannot email you a link yet." and takes no address. A team member's address never gets a portal link, and a customer's address cannot sign in to the team: with `EMAIL_SIGN_IN=true` each gets the link of their own kind, on whichever page they ask.

The routes are `POST /api/auth/sign-in/magic-link` (`{"email": "..."}`, always `{"status": true}`) and `POST /api/v1/portal/sign-in` (`{"token": "...", "as": "..."}`, from wilco's own origin), which answers 400 `link_expired` for a used, unknown or expired link, or when `as`, the address the page shows, is not the link's, and 403 `cannot_sign_in` for a person who may not sign in.

## The development sign-in

`DEV_SIGN_IN=true` adds `POST /api/auth/dev/sign-in`, which takes `{"email": "...", "name": "..."}` and signs that person in without any proof, for any name. A stored customer's address signs in as that customer. The same rules decide who gets in, with the address's domain standing in for Google's hosted domain and the address taken as verified: an address in an allowed domain, an invited address, or the named owner. The sign-in page then shows a form for it. It is for local work and automated tests.

`docker compose up` has it on, with `anna@example.com` as Owner. The API refuses to start with it when `NODE_ENV=production`, and unless `WILCO_BASE_URL` is `http` on `localhost`, `127.0.0.1` or `[::1]`, because it lets anyone in an allowed domain sign in as anyone.

## Sessions

- A session that is used stays signed in. Each day it is used, it is renewed for seven more days.
- A session not used for seven days ends. Since it is renewed at most once a day, it can end up to a day sooner.
- A session ends 30 days after its sign-in at the latest, however often it is used. The person then signs in again.
- When a session ends while the app is open, the next request sends the person to the sign-in page and back to the same page afterwards. A description or a comment being written is kept in the tab; other unsaved input is lost (see [Known limits](known-limits.md#sessions-and-unsaved-work)).
- Google sign-in starts, and with `EMAIL_SIGN_IN=true` requests for a link, are limited to 20 per 10 seconds per client address, kept in memory per process. Behind a proxy, set `TRUSTED_PROXIES`, or everyone counts as one address. See [Run behind a proxy and on the internet](proxy-and-internet.md).
