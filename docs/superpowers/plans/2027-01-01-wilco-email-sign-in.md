# Email sign-in for the team: implementation plan

**Goal:** the team signs in with a link by email when `EMAIL_SIGN_IN=true`.

**Spec:** `docs/superpowers/specs/2027-01-01-wilco-email-sign-in-design.md`. Prototype (look A, mail look 1): `.superpowers/prototypes/email-sign-in/` in the main tree.

## Global constraints

- `EMAIL_SIGN_IN` off: every answer, page and mail's words stay as today (mails get the new HTML).
- The four rules in `apps/api/src/auth/domain-rule.ts` (`admit`) are the only rules; no copy of them.
- No address in the audit log or in any answer that tells whether it is known.
- Every string is `$localize` or `i18n`; sentences as in the prototype and the spec.

## Review focus

- A refused or unknown address: same answer as an allowed one, no mail, one audit entry without the address.
- An invitation cancelled, a domain removed or a person disabled between the mail and the click: no session and no stored person left behind.
- A new person who sends no name, or a name of spaces: told so, and the same link still works.
- Two clicks of one link at once: one session, one person.
- `next` with another site's address: the app's start.

## Tasks

1. **Settings.** `config.emailSignIn: boolean` from `EMAIL_SIGN_IN`; refused without `SMTP_URL` and `MAIL_FROM`; counts as a sign-in method. `authMethodsSchema` gains `email: boolean`. Tests in `config.spec.ts`.
2. **Mail template.** `compose` in `mail-texts.ts` draws the prototype's template (look 1, palette in one object) for all mails; `teamSignInMail` and `invitationMail` with the prototype's words. Text parts of today's mails unchanged. Tests: button address escaped, nothing remote, both new mails' words.
3. **The link, API.** One send function decides by the stored person's kind: customer as today, otherwise the four rules through `admission` with the address's domain for `hd`, then the team's mail linking `/sign-in/link?token&as&next` (and `new=1` when nobody is stored). `POST /api/v1/sign-in/link` `{token, name?}`, public, own origin only: 400 `link_expired`, 400 `name_required` (token not used), 403 `cannot_sign_in`, else the session cookie. The rules run again here, and `markDomain` is set for a domain admission so `MembershipService.ensure` gives the role. `methodOf` `magic_link` is accepted for the team only when the setting is on. The portal's route never opens a team session, and the team's never a customer's. Sign-in mails are sent at once. Request limit 20 per 10 s when the setting is on. API e2e `email-sign-in.e2e-spec.ts` covers the spec's list.
4. **Invitations by mail.** With the setting on, `InvitationsService.create` queues the invitation mail in its transaction with a 7-day single-use link; the outbox does not give it up after 15 minutes, and clears its text once sent. Cancelled: the link opens nothing. `InvitationList` gains `mail: boolean` for People's words.
5. **Web.** Sign-in page look A; sent, expired and refused states; `/sign-in/link` with the button and, for a new person, the name; one ring from behind the card on "Check your email" (the backdrop's `arrival`, without its bot tile); People's Invite line and lead by `mail`; the sentence for `account_not_linked`; the portal's "Team members: sign in" without Google's name. Unit specs beside each.
6. **Flow and docs.** `e2e/flows/email-sign-in.spec.ts` (ask, join, sign out, sign in again, invitation; axe light and dark), reading the link from the outbox's log or table as `support-sign-in.spec.ts` does; the docs the spec lists; CHANGELOG [Unreleased]. Pictures are taken later.
