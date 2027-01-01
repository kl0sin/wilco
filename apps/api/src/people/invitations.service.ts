import { subject } from '@casl/ability';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  type CreateInvitation,
  type Invitation,
  type InvitationList,
  organisationRoleSchema,
  type OrganisationRole,
} from '@wilco/contracts';
import { type Kysely, sql, type Transaction } from 'kysely';
import { administersAll, allowed, type AppAbility } from '../access/ability.js';
import type { Access } from '../access/access.js';
import type { Caller } from '../access/caller.js';
import { AuditLogService, byCaller, Denied } from '../audit/audit-log.service.js';
import { addressKey } from '../auth/domain-rule.js';
import { invitationToken } from '../auth/link-token.js';
import { CONFIG, type Config } from '../config/config.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { isUniqueViolation } from '../db/unique-violation.js';
import { apiError, forbidden, validationFailed } from '../http/api-error.js';
import { invitationMail } from '../mail/mail-texts.js';
import { MailOutbox, queueMail } from '../mail/outbox.js';
import { customerWithKey } from '../service/customer-rows.js';
import { lockedAbility } from './organisation-lock.js';

const notFound = () =>
  new NotFoundException({ statusCode: 404, code: 'not_found', message: 'Not found' });

// Who may give which role follows People's role menu: Owners and Admins give Member and Admin, only an Owner gives Owner (`changeRole`).
const mayGive = (ability: AppAbility, orgId: string, role: OrganisationRole): boolean =>
  allowed(ability, 'updateRole', subject('User', { id: '', orgRole: role })) &&
  (role !== 'Owner' || allowed(ability, 'nameOwner', subject('Organisation', { id: orgId })));

// Invitations by address (sign-in invitations design): an Owner or Admin names an address and a role; the person whose verified Google address has the same key joins with that role at their first sign-in (`MembershipService.ensure`). With EMAIL_SIGN_IN on, a mail with a link tells them (email sign-in design, "Invitations"); without it no email is sent and no link is made.
@Injectable()
export class InvitationsService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    @Inject(CONFIG) private readonly config: Config,
    private readonly audit: AuditLogService,
    private readonly outbox: MailOutbox,
  ) {}

  // The open invitations, oldest first, and the allowed domains: for an Owner or Admin alone, refused before anything is read.
  async list(access: Access): Promise<InvitationList> {
    if (!administersAll(access.bindings)) throw forbidden();
    const rows = await this.db
      .selectFrom('invitation')
      .innerJoin('user', 'user.id', 'invitation.created_by')
      .select([
        'invitation.id',
        'invitation.email',
        'invitation.role',
        'invitation.created_at',
        'user.name',
      ])
      .where('invitation.accepted_at', 'is', null)
      .orderBy('invitation.created_at')
      .orderBy('invitation.id')
      .execute();
    return {
      invitations: rows.map((row) => ({
        id: row.id,
        email: row.email,
        role: organisationRoleSchema.parse(row.role),
        createdAt: row.created_at.toISOString(),
        invitedBy: row.name,
      })),
      domains: [...this.config.allowedEmailDomains],
      mail: this.config.emailSignIn,
    };
  }

  // Under the organisation lock, as every role change, so it reads the caller's rights and the people as the write will find them. Two invitations of one address at once: the open-key index keeps one, the other answers `already_invited`.
  async create(caller: Caller, body: CreateInvitation): Promise<Invitation> {
    try {
      const invitation = await this.audit.refusals(() =>
        this.db.transaction().execute(async (trx) => {
          const { orgId, ability } = await lockedAbility(trx, caller);
          if (!mayGive(ability, orgId, body.role))
            throw new Denied({
              action: 'invitation_created',
              outcome: 'denied',
              ...byCaller(caller),
              details: { role: body.role },
            });
          const key = addressKey(body.email);
          if (key === null) throw validationFailed({ email: 'invalid' });
          const member = await this.memberWithKey(trx, key);
          if (member?.disabled_at)
            throw apiError(409, 'disabled_member', 'This person is in wilco but disabled.');
          if (member) throw apiError(409, 'already_member', 'This person is already in wilco.');
          // One address is one kind of account (Customer Service design, "Who manages what").
          if (await customerWithKey(trx, key))
            throw apiError(409, 'customer_address', 'This address belongs to a customer.');
          const row = await trx
            .insertInto('invitation')
            .values({
              org_id: orgId,
              email: body.email.trim(),
              email_key: key,
              role: body.role,
              created_by: caller.userId,
            })
            .returning(['id', 'email', 'created_at'])
            .executeTakeFirstOrThrow();
          await this.audit.record(
            {
              action: 'invitation_created',
              outcome: 'success',
              ...byCaller(caller),
              target: { type: 'invitation', id: row.id },
              details: { role: body.role },
            },
            trx,
          );
          const inviter = await trx
            .selectFrom('user')
            .select('name')
            .where('id', '=', caller.userId)
            .executeTakeFirstOrThrow();
          if (this.config.emailSignIn) await this.mail(trx, row, inviter.name);
          return {
            id: row.id,
            email: row.email,
            role: body.role,
            createdAt: row.created_at.toISOString(),
            invitedBy: inviter.name,
          };
        }),
      );
      if (this.config.emailSignIn) this.outbox.sendSoon();
      return invitation;
    } catch (error) {
      if (isUniqueViolation(error, 'invitation_open_key'))
        throw apiError(409, 'already_invited', 'This address is already invited.');
      throw error;
    }
  }

  // The invitation's mail, in the transaction that makes it: a link of 7 days, for this invitation only.
  private async mail(
    trx: Transaction<DB>,
    invitation: { id: string; email: string },
    by: string,
  ): Promise<void> {
    const email = invitation.email.toLowerCase();
    const token = await invitationToken(trx, { email, invitationId: invitation.id });
    const link = new URL('/sign-in/link', this.config.baseUrl);
    link.searchParams.set('token', token);
    link.searchParams.set('as', email);
    // Somebody stored by a sign-in that never finished has a name already.
    const stored = await trx
      .selectFrom('user')
      .select('id')
      .where('email', '=', email)
      .executeTakeFirst();
    if (!stored) link.searchParams.set('new', '1');
    const { name: org } = await trx
      .selectFrom('organisation')
      .select('name')
      .executeTakeFirstOrThrow();
    await queueMail(trx, {
      to: invitation.email,
      kind: 'invitation',
      ...invitationMail({
        org,
        by,
        signIn: `${new URL(this.config.baseUrl).host}/sign-in`,
        link: link.toString(),
      }),
    });
  }

  // Deletes an open invitation. Someone who is not an Owner or Admin is refused before the invitation is read; an Admin cannot cancel an Owner invitation. An accepted one is not found: it is what lets its person back in.
  cancel(caller: Caller, id: string): Promise<void> {
    return this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
        const { orgId, ability } = await lockedAbility(trx, caller);
        const target = { type: 'invitation', id } as const;
        const denied = (role?: OrganisationRole) =>
          new Denied({
            action: 'invitation_cancelled',
            outcome: 'denied',
            ...byCaller(caller),
            target,
            details: role === undefined ? {} : { role },
          });
        if (!mayGive(ability, orgId, 'Member')) throw denied();
        const invitation = await trx
          .selectFrom('invitation')
          .select(['role', 'email'])
          .where('id', '=', id)
          .where('accepted_at', 'is', null)
          .forUpdate()
          .executeTakeFirst();
        if (!invitation) throw notFound();
        const role = organisationRoleSchema.parse(invitation.role);
        if (!mayGive(ability, orgId, role)) throw denied(role);
        await trx.deleteFrom('invitation').where('id', '=', id).execute();
        // A mail not sent yet does not go. One being sent this moment is left, never waited for under the organisation lock: its link opens nothing.
        await trx
          .deleteFrom('mail_outbox')
          .where('id', 'in', (eb) =>
            eb
              .selectFrom('mail_outbox')
              .select('id')
              .where('kind', '=', 'invitation')
              .where('to', '=', invitation.email)
              .where('sent_at', 'is', null)
              .forUpdate()
              .skipLocked(),
          )
          .execute();
        await this.audit.record(
          {
            action: 'invitation_cancelled',
            outcome: 'success',
            ...byCaller(caller),
            target,
            details: { role },
          },
          trx,
        );
      }),
    );
  }

  // The open invitation for an address key. With `lock`, inside a transaction, the row is locked until it ends, so a cancel waits for the sign-in that takes it; the check before a session is made (`admission`) runs outside one and only reads.
  async openFor(
    executor: Kysely<DB>,
    emailKey: string,
    { lock }: { lock: boolean },
  ): Promise<{ id: string; role: OrganisationRole } | undefined> {
    const row = await executor
      .selectFrom('invitation')
      .select(['id', 'role'])
      .where('email_key', '=', emailKey)
      .where('accepted_at', 'is', null)
      .$if(lock, (query) => query.forUpdate())
      .executeTakeFirst();
    return row && { id: row.id, role: organisationRoleSchema.parse(row.role) };
  }

  async accept(trx: Transaction<DB>, id: string, userId: string): Promise<void> {
    await trx
      .updateTable('invitation')
      .set({ accepted_at: sql<Date>`now()`, accepted_by: userId })
      .where('id', '=', id)
      .where('accepted_at', 'is', null)
      .execute();
  }

  async isOpen(id: string): Promise<boolean> {
    const row = await this.db
      .selectFrom('invitation')
      .select('id')
      .where('id', '=', id)
      .where('accepted_at', 'is', null)
      .executeTakeFirst();
    return row !== undefined;
  }

  // Whether the person joined by an invitation: rule 3, they keep getting in whatever the domains say.
  async acceptedBy(userId: string): Promise<boolean> {
    const row = await this.db
      .selectFrom('invitation')
      .select('id')
      .where('accepted_by', '=', userId)
      .executeTakeFirst();
    return row !== undefined;
  }

  // The person in wilco (with an organisation binding) whose address has this key. ponytail: every bound address is read and keyed here, so the key has one definition (`addressKey`); past some thousands of people, store the key on `user`.
  private async memberWithKey(
    trx: Transaction<DB>,
    key: string,
  ): Promise<{ disabled_at: Date | null } | undefined> {
    const members = await trx
      .selectFrom('user')
      .innerJoin('role_binding', (join) =>
        join
          .onRef('role_binding.principal_id', '=', 'user.id')
          .on('role_binding.principal_type', '=', 'user')
          .on('role_binding.scope_type', '=', 'organisation'),
      )
      .select(['user.email', 'user.disabled_at'])
      .execute();
    return members.find((member) => addressKey(member.email) === key);
  }
}
