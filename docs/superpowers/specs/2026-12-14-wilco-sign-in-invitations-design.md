# Sign in with any Google account, by invitation

## Why

Today only a Google Workspace domain listed in `ALLOWED_EMAIL_DOMAINS` gets in: the rule reads Google's hosted-domain claim (`hd`), and a personal Google account has none, so it is refused (`apps/api/src/auth/auth.ts`, `validateUserInfo`; `apps/api/src/auth/domain-rule.ts`). A small team without Workspace cannot use wilco at all.

The case that asks for it now: a three-person startup, today on GitHub Issues, wants wilco as its tracker. All three have personal Gmail accounts. The owner's words: "Co jeżeli ktoś ma mniejszy zespół i nie używa Google Workspace?"

## What changes, in one paragraph

An Owner or Admin invites a person by email address and gives them an organisation role. That person signs in with Google, on any Google account whose verified address is the invited one (`@gmail.com`, a Workspace domain, or another domain with a Google account made on it), and joins with that role. The domain rule stays as it is, beside invitations: a Workspace company still lets its whole domain in, and can invite outsiders. No email is sent, no link is made; the inviter tells the person to sign in.

## Goals

- A team with no Workspace can install wilco and work: the first Owner comes from `OWNER_EMAIL`, everyone else by invitation.
- An installation with `ALLOWED_EMAIL_DOMAINS` behaves as today for everyone in those domains.
- Invitations work the same through the development sign-in, so flows test them without Google.

## Non-goals

- GitHub, Microsoft or any other provider; passwords; email one-time codes. Invitations are kept free of Google so a later provider reuses them unchanged (GitHub also reports a verified address).
- Sending email of any kind; invite links.
- Project access inside an invitation. An invited person joins the organisation; projects are given on the project's Members page after their first sign-in, as today.
- Bulk invitations, invitation expiry, moving a person to another Google account.
- An MCP tool for invitations.

## Anti-goals (a failure even if it works)

- Any Google account getting in without an invitation or an allowed domain.
- An installation that works today behaving differently for its domain people.
- An email address in the audit log (the log never holds one: `auth.ts`, `rejected`).
- An invitation used by someone other than the owner of that address.

## Approaches considered

- **A. GitHub sign-in plus invite links.** Fits a team of developers; adds a provider, a setup step on GitHub, and links that can leak. Set aside once the team turned out to have Gmail.
- **B. Several providers (Google personal, Microsoft, GitHub, OIDC).** About twice the work, and nobody asked for more than one.
- **C. Email and password, or email codes.** Needs SMTP for resets and codes, or an Owner-made reset link; the weakest against reuse and phishing.
- **Picked (the owner's): Google for any account, plus invitations by address.** No new provider, nothing to leak, the least work. The owner: "A gdyby rozbudować w takim razie logowanie przez Google? … na zasadzie zaproszeń … administrator jak już ma dostęp, dodaje maile i użytkowników." Password and GitHub stay possible later on top of the same invitations.

## Who gets in

At every Google sign-in, `validateUserInfo` admits the person when any of these holds, and otherwise refuses:

1. **Allowed domain**: Google's `hd` is in `ALLOWED_EMAIL_DOMAINS` (today's rule, unchanged).
2. **Invited**: the person has no organisation binding yet (new, or stored but never given a session; see "A half-finished first sign-in" below), Google says the address is verified (`email_verified` true; Better Auth maps it to `emailVerified`), and its address key (below) matches an open invitation.
3. **Joined by invitation**: a returning person whose invitation was accepted. They keep getting in whatever the domains say; an Owner or Admin stops them by disabling them, as today.
4. **The named owner, when no domains are set**: `ALLOWED_EMAIL_DOMAINS` is empty, the address key equals that of `OWNER_EMAIL`, and Google says it is verified. This is how a team with no Workspace gets its first Owner. With domains set, the named owner gets in by rule 1 only, as today (my call: an installation with domains keeps exactly today's behaviour).

A disabled person is refused as today, and the `account_not_linked` rule stays: an address is tied to the first Google account that signed in with it, so an invitation is used once, by one account.

A person admitted by rule 1 whose domain is later removed is refused, as today. Rule 3 covers people with an accepted invitation; it is recorded by the accepted invitation row, not by a new column on `user`. A domain person who was invited (to join as Admin, say) and accepted it therefore keeps getting in after their domain is removed, unlike their colleagues (my call: the invitation was a decision about that person; the self-host doc says so). The doc also says plainly that removing a domain locks out the people who came by it, so an installation moving from domains to invitations invites its people first, or keeps the domain.

### A half-finished first sign-in

Better Auth stores the person and their Google account (after `validateUserInfo`) in one transaction and creates the session in a later one, where `beforeSession` runs `MembershipService.ensure`. Two things follow (my calls):

- **The second check is in `ensure`.** When the person has no organisation binding yet, `ensure` gives one only if they are admitted now: by domain in this very sign-in, by a matching open invitation, or by rule 4. The session carries no `hd`, and the address's own domain proves nothing, so how `validateUserInfo`'s domain admission reaches `ensure` (the request context, for instance) is left to the builder; the development sign-in passes it the same way. Otherwise it throws and no session is made: an invitation cancelled in that window means no entry. It no longer falls back to Member for someone unknown.
- **"New" means "no organisation binding".** A person stored but never bound (the session failed, or the invitation was cancelled in between) is treated as new at the next sign-in, so a fresh invitation lets them in, and `POST /api/v1/invitations` answers `already_member` only for a person with an organisation binding.

The development sign-in (`apps/api/src/auth/dev-sign-in.ts`) uses the same rules with the address it is given standing in for a verified one (it is development only and already trusts the address).

### The address key

Invitations and `OWNER_EMAIL` are matched on a key, never on the typed text:

- trimmed and lower-cased (plain ASCII only, as `isOwnerEmail` requires today; anything else matches nothing);
- for `gmail.com` and `googlemail.com`: dots in the part before `@` removed, and `googlemail.com` read as `gmail.com`, because Google treats `jan.kowalski@gmail.com` and `jankowalski@gmail.com` as one mailbox and the inviter may type it either way.

Nothing else is stripped (no `+tag` rule). The key is one small function beside `isOwnerEmail`, with its own spec; `isOwnerEmail` uses it too.

## Roles

- The invitation carries the organisation role the person gets at first sign-in: Member or Admin, or Owner when an Owner invites. Who may give which role follows the role menu on People exactly: an Admin cannot invite an Owner.
- `OWNER_EMAIL` still wins: its person is raised to Owner at any sign-in while the organisation has no active Owner, invitation or not, as `membership.ensure` does today.
- An open invitation keeps its role when its inviter is later demoted or disabled (my call: it was the organisation's decision when made, as a role change already given is; an Owner can cancel it).
- Admins see every open invitation, Owner ones included, as they see Owners on People; an Admin cannot cancel an Owner invitation (403, logged `denied` as other refused people writes are), mirroring "Only an Owner can change an Owner." Its Cancel is not offered to them.
- The role is applied in `MembershipService.ensure` (it runs before every session, under the organisation lock): when the person has no organisation binding yet and an open invitation matches their address key, the binding gets the invitation's role and the invitation is marked accepted with the person's id, in the same transaction. Without a matching invitation the default stays Member.
- A person from an allowed domain may also be invited, to join with a role other than Member; their invitation is used the same way.

## Data

One table, `invitation` (migration 0039, `db.types.ts` regenerated):

- `id` uuid (uuidv7 default), `org_id`;
- `email`: the address as typed, shown to Owners and Admins;
- `email_key`: the address key; unique among open invitations (accepted_at is null);
- `role`: organisation role;
- `created_by` (user id), `created_at`;
- `accepted_at`, `accepted_by` (user id), both null until used.

Cancelling an open invitation deletes its row. An accepted row stays: it is what rule 3 reads.

## API

Owners and Admins only; everyone else is refused 403 before anything is looked up. Writes must come from the origin of `WILCO_BASE_URL`, like every people write. Contracts in `packages/contracts` (zod/mini, the address validated as an email).

- `GET /api/v1/invitations`: `{ invitations, domains }`: the open invitations (`id`, `email`, `role`, `createdAt`, the inviter's name) and the allowed domains, which People's lead sentence needs and nothing else sends today.
- `POST /api/v1/invitations` `{ email, role }`: 201 with the invitation. 409 with a code when the address key already belongs to a person in wilco (`already_member`; a disabled one: `disabled_member`, so the page can say "Enable them instead") or to an open invitation (`already_invited`). 403 when the role is above what the caller may give.
- `DELETE /api/v1/invitations/:id`: cancels an open one; 404 for an unknown or accepted id.

Audit: `invitation_created` and `invitation_cancelled` with the invitation id as target and the role, never the address. The person's later sign-in and role are logged as today. A refusal of someone neither in a domain nor invited is `sign_in_rejected` with a new reason `not_invited` (and `hostedDomain` when Google sent one); `domain_not_allowed` remains in old entries.

## The People page

Today, for Owners and Admins, the header says "People from your allowed domains join by signing in at <address>" with Copy link. It gains an Invite action, a short form (address, role) and the open invitations (address, role, who invited, when, Cancel). The lead sentence follows the setup: with domains, it names them and invitations; without, it says people join by invitation.

The owner's pick from the prototype (`.superpowers/prototypes/invitations/`, option A, 2026-12-14): "bardziej podoba mi się opcja A, opcja B to tak na siłę doklejona lista."

- **Invited people are rows of the people table**, above everyone else whatever the sort (my call: they wait for an action). The Person cell: a quiet empty face with "@", the address as the name, a small "Invited" tag, and under it "Invited today by Anna K." (the day as Last seen words it). Role: the role in plain words, no menu. Last seen: "Never signed in". Assistant, Projects and Joined: empty ("–"). More (···) has one item, Cancel invitation; an Admin gets no More on an Owner invitation (my call: they may not cancel it).
- **Stacked (under 960 px of sheet, and at 390)** the row is a block like a person's: the Person cell on top, More at its corner, then Role and Last seen as label and value pairs.
- **A filter chip "Invited"** after Disabled keeps only the invited rows; with none it says "Nobody is invited." with Show everyone, as the other chips do.
- **The Invite action** is an ink button at the header's end. It opens one line under the header, no box: "Google address" (an email field), "Role" (Member, Admin, and Owner for an Owner), Invite (ink) and Cancel (quiet), and under them "They sign in with Google on this address and join with this role. wilco sends no email: tell them yourself." Focus goes to the address; Cancel or Escape closes it and returns focus to Invite. A refusal shows under the line: "<address> is already invited.", "<address> is already in wilco.", or for a disabled person "<address> is disabled. Enable them instead."; the form keeps what was typed. A success closes the line, adds the row and announces "<address> invited as Admin" in the existing polite way (no toast if the page has none).
- **The lead**: without domains "People you invite join by signing in with Google at <address>"; with domains "People from <domains> join by signing in at <address>. Invite anyone else." Copy link stays.

Members see no invitations and no Invite action.

## The sign-in page

- The refusal sentence for `not_invited` (and the old `domain_not_allowed`): "This Google account has no access to this wilco. Ask an Owner or Admin to invite it." The page shows a fixed sentence per code as today.
- The lead "Use the account your organisation gave you." becomes "Sign in with your Google account." (it no longer has to be one an organisation gave).

## Configuration

- `ALLOWED_EMAIL_DOMAINS` becomes optional (unset or empty: no domain is let in, only invitations and `OWNER_EMAIL`). When set, it is validated as today.
- The check "OWNER_EMAIL must have a domain listed in ALLOWED_EMAIL_DOMAINS" applies only when domains are set. Without domains, `OWNER_EMAIL` is any address.
- Nothing else is added: no switch to turn invitations on or off.

## Documentation

- `docs/self-host/sign-in.md`: who gets in (the four rules), invitations, the address key, and the Google console step that is easy to miss: an OAuth consent screen of user type **Internal** lets only that Workspace in, whatever wilco allows; to invite anyone outside it, the user type must be **External** and the app published ("In production"). With only the basic scopes (`openid`, `email`, `profile`) Google asks for no app verification. Remove "There are no passwords" only if it stops being true (it stays true).
- `docs/guide/admin/manage-people.md`: inviting and cancelling.
- The in-app help pages that mirror these, the `.env` example and its comments, CHANGELOG.

## Tests

- Unit: the address key (case, Gmail dots, googlemail, non-ASCII refused, other domains untouched); the admission rules as a pure function if the builder extracts one.
- API e2e, on the stubbed Google token endpoint the sign-in specs already use: a Gmail profile with no `hd` is refused without an invitation and admitted with one, with the invited role; `email_verified: false` is refused even when invited; a second Google account with the invited address after acceptance is `account_not_linked`; a returning invited person gets in with the domain list empty; `OWNER_EMAIL` on Gmail with no domains becomes Owner, and with domains set is refused without the `hd`; an invitation cancelled between admission and session gives no session, and a new invitation lets that person in next time; an Admin's cancel of an Owner invitation is 403; a domain person still gets in and becomes Member; the invitations API: roles an Admin may not give, 409 codes, 403 for a Member, cancel, audit entries without an address.
- Config spec: no domains is accepted; the owner-domain check only with domains.
- Flows: on People, an Owner invites an address, it is listed, a development sign-in with that address joins with the role and the invitation leaves the list; cancel; a Member sees neither. The sign-in page shows the refusal sentence.

## Left to the builder

- Where the admission rules live (inside `validateUserInfo` or a pure function it calls), and how the invitation lookup is shared with `ensure`.
- Error and empty-state wording on People beyond the sentences above, within the repo's style.
- Whether `GET /api/v1/users` needs anything new (it should not: an invited person who never signed in is not a user).
