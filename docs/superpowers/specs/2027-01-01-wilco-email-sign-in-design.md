# The team signs in with a link by email

Status: the owner picked look A (email in sight) on 2027-01-01, and with it the two rules below on turning it on and on who gets a link. He asked for a mail that is "not such plain text", and picked its look 1, the card, on 2027-01-01.

## Why

The team can sign in only with Google, so whoever installs wilco first makes an OAuth client in Google Cloud, and a team without Google accounts cannot use wilco at all. Customers already sign in to the support portal with a link by email. The team gets the same way in.

## Goals

- An install with only `SMTP_URL`, `MAIL_FROM` and `OWNER_EMAIL` works: the first Owner signs in by a link, invites the others, and they join.
- An install that does not turn this on behaves exactly as today.
- The four admission rules (sign-in invitations design, "Who gets in") stay the only rules.

## Non-goals

OpenID Connect (the next step, its own design), passwords, one-time codes, linking a Google account to a person who joined by email, changing one's name later, sending an invitation again.

## Approaches

- **A link by email (picked by the owner in conversation, 2027-01-01).** Reuses the customers' magic link, mail outbox and confirming page. Needs a mailbox to send from.
- **OpenID Connect first.** One setting for many providers, but someone must run a provider. Second step.
- **Passwords.** Needs resets, so it needs mail anyway, and is the weakest.

## Turning it on

A new setting, `EMAIL_SIGN_IN=true`, which needs `SMTP_URL` and `MAIL_FROM`. It is not on by itself when mail is set: an install with Customer Service has mail already, and an upgrade must not open a second way in for its team. The start-up check "no sign-in method is on" accepts it as a method. `GET /api/v1/auth/methods` gains `email`.

## Who gets a link

- The same four rules, with the address's own domain standing in for Google's hosted domain and the address taken as verified, as the development sign-in does. So an address in `ALLOWED_EMAIL_DOMAINS` gets in by its mailbox. The self-host page says what that means: anyone who can read mail at such an address can join, shared and group mailboxes included. `gmail.com` and `googlemail.com` are refused as allowed domains at start while links are on; the docs say never to list any public mail domain.
- A +tag is no new person (ruling after the review, 2027-01-01): for somebody not stored and without an open invitation for that exact address, the domain rule by link does not admit an address that equals a stored person's once both lose their `+tag`. So a disabled person does not come back by a plus address. Google's path and the matching of invitations stay as they are. Other aliases of one mailbox cannot be recognised; the docs say so.
- A person who signed in with Google before may use a link too. The page says plainly that a mailbox given to somebody else gives the old person's access: disable people who leave.
- A person who joined by a link and then tries Google is refused as today (`account_not_linked`); the sentence becomes "This address signs in with a link by email.", or, on a server without links, "This address is tied to another way to sign in. Ask whoever runs your wilco." The docs warn of it before the setting is turned off.
- Rules run twice: before a mail is queued, and again at the click, for returning people too, so a removed domain, a disabled person or a cancelled invitation stops a link already sent. `MembershipService.ensure` still gives the first role.
- Someone who may not get in gets the same answer on the page and no mail. The refusal goes to the audit log without the address.
- The stored person's kind decides the mail, never a field from the browser: a customer gets the portal's link, a team member the team's.

## The link

- 15 minutes, single use, stored hashed, as the customers'. It opens `/sign-in/link`, whose button starts the session, so a mail scanner cannot use it up. A page asked for while signed out is kept through the link (`returnPath`), so connecting an assistant still works.
- A new person types their name there before joining: a link carries no name and the app has no place to change one. The token is not used up by a missing name.
- The page sends the address it shows (`as`) with the token, at the team's door and the portal's. One that is not the link's is refused as `link_expired`, and the link still works.
- The expired page says "A link works once, and only for a short time. Send yourself a new one.", true of a sign-in's 15 minutes and an invitation's 7 days.
- A mail that could not be sent leaves one warning in the log: its kind and the reason, never an address or a link.
- A sign-in mail is sent at once, not at the outbox's next pass (up to 30 seconds). The customers' links gain this too.
- Requests from one client address: as many as the Google start allows (20 in a row per 10 seconds), since an office shares one address, and sixty an hour. Links an hour to one mail address, counted without its `+tag`: five for each client address, so a stranger cannot use up somebody else's, and twenty in all. The customers' links the same. Past a limit the answer stays the same.
- A team session is the same as after Google: seven days from the last use, 30 at most.

## Invitations

With `EMAIL_SIGN_IN` on, inviting sends a mail whose link lasts 7 days, works once, and only while the invitation is open. After that the person asks for a link on the sign-in page; the invitation stands. Without it, People says what it says today.

## The look

Prototype: `.superpowers/prototypes/email-sign-in/`. The sign-in page is look A: the email field and "Email me a link" in sight, "or" and Continue with Google under them when the server has Google, the development sign-in last. The other screens: Check your email (one ring goes out from behind the card), the link's page, the name, the expired link, People's Invite line, both mails.

## The mails

One HTML template for every mail wilco sends, the customers' included (`mail.js` in the prototype): tables and inline styles, nothing remote and no picture, a hidden preview line, the mark (wilco's for the team, the organisation's initials and "<Org> support" for customers), a large heading, the text, one button, a quiet note and a foot. The owner picked look 1, the card, on 2027-01-01: a white card on the canvas like the sign-in page (look 2, navy, was not picked). The colours sit in one object. The plain text part stays as it is. A reply's Markdown is drawn as today, without a quote box or a side line.

## Checks

- Unit: settings, admission by link, the mails' words, the sign-in flow.
- API e2e: first Owner by link on an install without Google; invited person joins with the role and name; refused address gets the same answer, no mail and an audit entry; cancelled invitation, removed domain and disabled person after the mail is sent; link used twice; missing name keeps the link; customer and team addresses at either door; setting off changes nothing.
- Flow: ask for a link, join, sign out, sign in again; axe in both themes; 390, 1440 and 1920.
- Docs: `sign-in.md`, `settings.md`, `install.md`, `install-on-a-server.md`, `proxy-and-internet.md`, `audit-log.md`, the guide's people and sign-in pages, `.env` examples, CHANGELOG.
