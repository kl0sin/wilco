# Sign in by invitation: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Any Google account whose verified address an Owner or Admin invited signs in with the invited organisation role; the domain rule stays beside it; `ALLOWED_EMAIL_DOMAINS` becomes optional.

**Architecture:** One pure module decides admission (address key, the four rules). Better Auth's `validateUserInfo` applies it at every Google sign-in, and `MembershipService.ensure` checks again before a first binding and takes the invitation's role. A new `invitation` table with a small Owner/Admin API (`/api/v1/invitations`) feeds both; People gets an Invite action whose look comes from a prototype round.

**Tech Stack:** NestJS, Kysely on PostgreSQL 18, Better Auth 1.7.26, zod/mini contracts, Angular 22 (signals), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-14-wilco-sign-in-invitations-design.md` (approved 2026-12-14). Read it whole before Task 1.

## Global Constraints

- The audit log never holds an email address: invitations are logged by id and role.
- An installation with `ALLOWED_EMAIL_DOMAINS` set behaves as today for its domain people and for `OWNER_EMAIL` (rule 4 applies only when no domains are set).
- Address key: trimmed, lower-cased, plain ASCII only (`/^[\x21-\x7e]+$/`, else no match); for `gmail.com` and `googlemail.com` dots before `@` removed and the domain read as `gmail.com`; nothing else stripped.
- An Admin cannot create or cancel an Owner invitation; the refusal is a `denied` audit entry, as refused role changes are.
- New audit reason `not_invited`; `domain_not_allowed` stays valid for old entries.
- Sentences fixed by the spec: "This Google account has no access to this wilco. Ask an Owner or Admin to invite it." and "Sign in with your Google account."
- Migration number 0039. Every visible string `$localize`/`i18n`. Invented test data only (`example.com`, Anna K. and the rest), names via `stampNow()` in flows.
- Branch `feat/sign-in-invitations` in `../wilco-invitations`; commits by the repo's style, no co-author lines.

## Review Focus

1. An invitation typed with capitals or Gmail dots (`Jan.Kowalski@GMail.com`) must admit `jankowalski@gmail.com`: pinned in Task 1 and Task 6.
2. A person refused once (not invited), then invited, must get in on the next try: no user row may be left behind by the refusal, and a stored but unbound person counts as new. Pinned in Task 6.
3. An invited address that Google reports unverified (`email_verified: false`) must be refused even with an open invitation. Pinned in Task 6.
4. Two Owners inviting the same address at once must leave one open invitation (the partial unique index), the second answering 409 `already_invited`. Pinned in Task 4.
5. A disabled person with an accepted invitation must stay out: rule 3 never overrides the disabled check. Pinned in Task 6.

---

### Task 1: The address key and the admission rules

**Files:**
- Modify: `apps/api/src/auth/domain-rule.ts`
- Test: `apps/api/src/auth/domain-rule.spec.ts`

**Interfaces:**
- Produces:
  - `addressKey(email: string): string | null` (null for non-ASCII or no `@`).
  - `isOwnerEmail(email: string, ownerEmail: string): boolean`, now `addressKey(email) !== null && addressKey(email) === addressKey(ownerEmail)`.
  - `type Admission = 'domain' | 'invited' | 'joined' | 'owner'`.
  - `admit(input: { hd: unknown; emailVerified: boolean; email: string; bound: boolean; disabled: boolean; openInvitation: boolean; acceptedInvitation: boolean }, config: { allowedEmailDomains: readonly string[]; ownerEmail: string }): Admission | 'not_invited' | 'user_disabled'`. Order: disabled → `user_disabled`; rule 1 (`hostedDomainAllowed`) → `domain`; `acceptedInvitation` → `joined`; `!bound && emailVerified && openInvitation` → `invited`; no domains set, `emailVerified`, `isOwnerEmail` → `owner`; else `not_invited`.

- [ ] **Step 1: Write the failing tests** in `domain-rule.spec.ts`:
  - `addressKey`: `' Anna@Example.COM '` → `'anna@example.com'`; `'Jan.Kowalski@GMail.com'` → `'jankowalski@gmail.com'`; `'j.k@googlemail.com'` → `'jk@gmail.com'`; `'jan+x@gmail.com'` → `'jan+x@gmail.com'`; `'a.b@example.com'` keeps its dot; `'anna@examplK.com'` → `null`.
  - `admit`: one case per rule and per refusal, including `emailVerified: false` with `openInvitation: true` → `not_invited`, `disabled: true` with `acceptedInvitation: true` → `user_disabled`, the owner on Gmail with domains `[]` → `owner` and with domains `['example.com']` and no `hd` → `not_invited`, `bound: true` with `openInvitation: true` and nothing else → `not_invited`.
- [ ] **Step 2: Run** `cd apps/api && pnpm exec vitest run src/auth/domain-rule.spec.ts`. Expected: FAIL (`addressKey` not exported).
- [ ] **Step 3: Implement** the three functions above; keep `hostedDomainAllowed` as it is.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): An address key and one rule for who may sign in`.

### Task 2: Domains become optional

**Files:**
- Modify: `apps/api/src/config/config.ts:178-190, 308-312`, `deploy/.env.example`, `deploy/compose.yml`, `docker-compose.yml` (where they name the variable)
- Test: the config spec beside it (`apps/api/src/config/config.spec.ts`)

**Interfaces:**
- Produces: `config.allowedEmailDomains: string[]`, empty when the variable is unset or blank.

- [ ] **Step 1: Failing tests:** unset `ALLOWED_EMAIL_DOMAINS` loads with `allowedEmailDomains: []`; blank loads with `[]`; a set but malformed list is refused with today's message; `OWNER_EMAIL=anna@gmail.com` with no domains loads; with `ALLOWED_EMAIL_DOMAINS=example.com` it is still refused ("must have a domain listed in ALLOWED_EMAIL_DOMAINS").
- [ ] **Step 2: Run** the spec. Expected: FAIL on the unset case.
- [ ] **Step 3: Implement:** the field optional, transformed to `[]` when empty, validated only when non-empty; the owner-domain check only when the list is non-empty. `deploy/.env.example` comment: domains are optional, invitations work without them.
- [ ] **Step 4: Run** the spec. Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): ALLOWED_EMAIL_DOMAINS may be left out`.

### Task 3: The invitation table

**Files:**
- Create: `apps/api/src/db/migrations/0039_invitations.ts`
- Modify: `apps/api/src/db/migrations/index.ts`, `apps/api/src/db/db.types.ts` (regenerated), `apps/api/test/migrate.e2e-spec.ts` (its list of names)

**Interfaces:**
- Produces: table `invitation` (`id uuid default uuidv7() primary key`, `org_id uuid not null references organisation`, `email text not null`, `email_key text not null`, `role text not null check (role in ('Owner','Admin','Member'))`, `created_by uuid not null references "user"`, `created_at timestamptz not null default now()`, `accepted_at timestamptz`, `accepted_by uuid references "user"`, check that `accepted_at` and `accepted_by` are both null or both set); unique index `invitation_open_key on invitation (email_key) where accepted_at is null`; index on `accepted_by`. Grants to the app role, as 0036 does: `select`, `insert (org_id, email, email_key, role, created_by)`, `update (accepted_at, accepted_by)`, `delete`.

- [ ] **Step 1:** Add the migration in the style of `0036_code_rules.ts`, with one comment line on why the table exists (spec "Data").
- [ ] **Step 2:** Register it in `index.ts` as `'0039_invitations'`, add it to `migrate.e2e-spec.ts`, regenerate `db.types.ts` with `pnpm --filter @wilco/api run db:types` against your migrated test database (`DATABASE_URL` pointing at it).
- [ ] **Step 3: Run** `migrate.e2e-spec.ts` on a test database of your own (CLAUDE.md "One API e2e spec"). Expected: PASS.
- [ ] **Step 4: Commit** `feat(api): A table for invitations`.

### Task 4: Contracts, the invitations API and its audit

**Files:**
- Modify: `packages/contracts/src/access.ts`, `packages/contracts/src/index.ts`
- Create: `apps/api/src/people/invitations.service.ts`, `apps/api/src/people/invitations.controller.ts`
- Modify: the people module that registers `UsersController`, `apps/api/src/audit/audit-log.service.ts` (actions, target type `'invitation'`, reason `not_invited`), `apps/api/src/audit/audit-log.service.spec.ts` (its key list)
- Test: `apps/api/test/invitations.e2e-spec.ts`

**Interfaces:**
- Consumes: `addressKey` (Task 1), `config.allowedEmailDomains` (Task 2), table `invitation` (Task 3).
- Produces:
  - Contracts: `createInvitationSchema = z.object({ email: z.email(), role: organisationRoleSchema })`, `invitationSchema = z.object({ id, email, role, createdAt, invitedBy: z.string() })` (inviter's name), `invitationListSchema = z.object({ invitations: z.array(invitationSchema), domains: z.array(z.string()) })`, and their types `CreateInvitation`, `Invitation`, `InvitationList`.
  - `InvitationsService.list(access): Promise<InvitationList>`, `.create(caller, body): Promise<Invitation>`, `.cancel(caller, id): Promise<void>`, and for Task 6 `.openFor(trx, emailKey): Promise<{ id: string; role: OrganisationRole } | undefined>`, `.accept(trx, id, userId): Promise<void>`, `.acceptedBy(userId): Promise<boolean>`.
  - Routes: `GET /api/v1/invitations` 200, `POST` 201, `DELETE /:id` 204.
  - Audit: `invitation_created: { role }`, `invitation_cancelled: { role }`, target `{ type: 'invitation', id }`.

- [ ] **Step 1: Failing e2e tests** in `invitations.e2e-spec.ts` (sign in with `signInAs` from `test/support/auth.ts`):
  - an Owner creates `{ email: 'Maja.W@Gmail.com', role: 'Admin' }` → 201; GET lists it with `invitedBy` the Owner's name and `domains` the config's list;
  - a second create of `majaw@gmail.com` → 409 `already_invited`; two creates of one new address at once → one 201, one 409;
  - an address of a person with an organisation binding → 409 `already_member`; of a disabled one → 409 `disabled_member`;
  - an Admin creating `role: 'Owner'` → 403 and a `denied` entry; an Admin cancelling an Owner's Owner invitation → 403; an Admin cancelling an Admin invitation → 204;
  - a Member: GET, POST and DELETE all 403, before any lookup;
  - DELETE of an unknown id → 404; a write from another origin → refused as other people writes are;
  - the audit rows of create and cancel hold the role and the invitation id and no `@` anywhere in `details`.
- [ ] **Step 2: Run** the spec on your test database. Expected: FAIL (404 on the routes).
- [ ] **Step 3: Implement** the contracts (then `pnpm --filter @wilco/contracts run build`), the service and controller following `UsersController`/`MembershipService` (abilities through `allowed()` with `subject('Organisation', …)`: creating or cancelling an Owner invitation needs `nameOwner`, everything else `updateRole` on users), the audit types. The 409 for `already_member` checks a person whose `email` has the same key and who holds an organisation binding.
- [ ] **Step 4: Run** the spec, `audit-log.service.spec.ts` and `people.e2e-spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): Owners and Admins invite people by address`.

### Task 5: The sign-in page's sentences

**Files:**
- Modify: `apps/web/src/app/sign-in/sign-in-page.ts:70-80` and the error sentence map in the same folder
- Test: `apps/web/src/app/sign-in/sign-in-page.spec.ts`

- [ ] **Step 1: Failing tests:** `?error=not_invited` and `?error=domain_not_allowed` both show "This Google account has no access to this wilco. Ask an Owner or Admin to invite it."; the lead without a session error reads "Sign in with your Google account."
- [ ] **Step 2: Run** `cd apps/web && pnpm exec ng test --watch=false --include src/app/sign-in/sign-in-page.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the two sentences.
- [ ] **Step 4: Run** it again. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): The sign-in page speaks of invitations`.

### Task 6: Admission at sign-in and the invited role

**Files:**
- Modify: `apps/api/src/auth/auth.ts` (`validateUserInfo`, the session `before` hook, `AuthDeps.beforeSession`), `apps/api/src/auth/dev-sign-in.ts`, `apps/api/src/people/membership.service.ts` (`ensure`), `apps/api/src/app.module.ts:147`
- Test: `apps/api/test/auth.e2e-spec.ts`, `apps/api/test/dev-sign-in.e2e-spec.ts`, `apps/api/test/support/auth.ts` (let `googleSignIn` take `email_verified`)

**Interfaces:**
- Consumes: `admit`, `addressKey` (Task 1); `InvitationsService.openFor`, `.accept`, `.acceptedBy` (Task 4).
- Produces: `beforeSession(user, origin, viaDomain: boolean)`; `MembershipService.ensure(user, origin, viaDomain: boolean): Promise<OrganisationRole>`, which for a person with no organisation binding gives a binding only when `viaDomain`, an open invitation matches `addressKey(user.email)` (role from it, invitation accepted in the same transaction), or rule 4 holds; otherwise it records `sign_in_rejected` `not_invited` and throws `APIError('FORBIDDEN', { code: 'not_invited' })`. How `validateUserInfo`'s domain admission reaches the session hook of the same request is the builder's choice (the spec leaves it); the tests below pin the behaviour.
- `validateUserInfo` builds `admit`'s input from the profile (`hd`, `email_verified`), the stored person if any (`bound` = has an organisation binding, `disabled`), `openFor` and `acceptedBy`, and maps `not_invited` and `user_disabled` to today's refusal shape (audit entry, `error` code). It runs before any row is written, so a refusal leaves nothing behind.

- [ ] **Step 1: Failing tests** in `auth.e2e-spec.ts` (Google stub), each a fresh `sub`:
  - Gmail profile, no `hd`, no invitation → redirected with `error=not_invited`, audit `not_invited` with `hostedDomain: null`, no `user` row;
  - then an Owner invites `Maja.W@gmail.com` as Admin → the same profile (`majaw@gmail.com`) signs in, has role Admin, the invitation is accepted and no longer listed;
  - invited, but `email_verified: false` → `not_invited`;
  - after acceptance, a second `sub` with the same address → `account_not_linked`;
  - with the app configured without domains, the invited person signs in again → admitted (`joined`); disabled by an Owner → refused `user_disabled`;
  - no domains, `OWNER_EMAIL` on Gmail → Owner; with domains set and no `hd` → `not_invited`;
  - a domain person (`hd` allowed, no invitation) → Member, as today; a domain person with an Admin invitation → Admin;
  - `ensure` called directly (`app.get(MembershipService)`) for a stored person with no binding, no invitation, `viaDomain: false` → throws `not_invited` and writes no binding; a new invitation then → the next `ensure` gives its role.
- In `dev-sign-in.e2e-spec.ts`: an address outside the domains is refused `not_invited` without an invitation and admitted with one, with its role.
- [ ] **Step 2: Run** both specs on your test database. Expected: FAIL.
- [ ] **Step 3: Implement** as in Interfaces. The development sign-in applies `admit` with `hd` = the address's domain (today's behaviour) and `emailVerified: true`.
- [ ] **Step 4: Run** both specs, then `people.e2e-spec.ts`, `session-life.e2e-spec.ts`, `audit-log.e2e-spec.ts`, `role-guard.e2e-spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): An invited Google account signs in with its role`.

### Task 7: People: invite and the open invitations (waits for the owner's pick)

The look is chosen by the owner from a clickable prototype (controller's job, run beside Tasks 1 to 6; `.superpowers/prototypes/invitations/`). This task starts only once the pick is written into the spec's "The People page" section, which then fixes the layout, the form's place and the sentences.

**Files:**
- Create: `apps/web/src/app/people/invitations.store.ts` (+ spec), the part(s) the pick needs under `apps/web/src/app/people/`
- Modify: `people-page.ts`, `people-page.html` (the lead sentence and the Invite action), a styleguide entry in `apps/web/src/app/styleguide/people-controls.ts` if a new part appears
- Test: the new specs, `e2e/flows/people.spec.ts`, the styleguide category holding people controls

**Interfaces:**
- Consumes: `invitationListSchema`, `invitationSchema`, `createInvitationSchema` and the routes (Task 4).
- Produces: `InvitationsStore` with `state`, `invitations`, `domains`, `load()`, `invite(body)`, `cancel(id)`, in the style of `PeopleStore` (never optimistic, pending tasks so `whenStable()` waits).

- [ ] **Step 1: Failing tests:** store specs for load, invite (409 codes give the sentences the pick fixes; `disabled_member` offers to enable), cancel; page specs: a Member sees no Invite and no invitations; an Admin gets no Cancel on an Owner invitation; the lead reads per the pick with and without domains. Flow in `people.spec.ts`: an Owner invites a stamped Gmail address as Admin, sees it listed, a development sign-in with that address joins as Admin and the invitation leaves the list; cancel; a Member sees neither.
- [ ] **Step 2: Run** the specs. Expected: FAIL.
- [ ] **Step 3: Implement** to the pick.
- [ ] **Step 4: Run** the specs, the flow (`WILCO_E2E_SLOT=<letter> … flows/people.spec.ts --project chromium chromium-shared`) and the styleguide category; then the `ui-check` skill at 1440, 1920 and 390, light and dark.
- [ ] **Step 5: Commit** `feat(web): Invite people from People`.

### Task 8: Documentation

**Files:**
- Modify: `docs/self-host/sign-in.md`, `docs/guide/admin/manage-people.md`, the in-app help pages that mirror them (find them with `grep -rl "allowed domain" apps/api/src/help docs/guide`), `CHANGELOG.md`

- [ ] **Step 1:** `sign-in.md`: the four rules; invitations; the address key; the consent-screen step (Internal lets only that Workspace in; External and published for invitations; basic scopes need no verification); that removing a domain locks out the people who came by it, so invite them first; `OWNER_EMAIL` without domains. `manage-people.md`: invite, cancel, who may invite whom.
- [ ] **Step 2: Run** `pnpm run format:check`, `node --test scripts/*.test.mjs` and `help.e2e-spec.ts`. Expected: PASS.
- [ ] **Step 3: Commit** `docs: Sign in by invitation`.

## Order and lanes

Tasks 1 → 2 → 3 → 4 → 6 in order; 5 and 8 at any point after 4; 7 after the owner's pick and Task 4. On a working day one lane: one builder takes 1 to 6 and 8, then 7 after the pick.
