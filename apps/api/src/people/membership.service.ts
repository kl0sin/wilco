import { Inject, Injectable } from '@nestjs/common';
import { organisationRoleSchema, type OrganisationRole } from '@wilco/contracts';
import type { Kysely } from 'kysely';
import type { CallerBinding } from '../access/ability.js';
import type { RequestOrigin } from '../access/caller.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { CONFIG, type Config } from '../config/config.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';

@Injectable()
export class MembershipService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    @Inject(CONFIG) private readonly config: Config,
    private readonly audit: AuditLogService,
  ) {}

  // The person's organisation bindings. A role the contract does not know throws, so the guard never builds an ability from it.
  async bindingsOf(userId: string): Promise<CallerBinding[]> {
    const bindings = await this.db
      .selectFrom('role_binding')
      .select(['scope_id', 'role'])
      .where('principal_type', '=', 'user')
      .where('principal_id', '=', userId)
      .where('scope_type', '=', 'organisation')
      .execute();
    return bindings.map((binding) => ({
      scopeType: 'organisation',
      scopeId: binding.scope_id,
      role: organisationRoleSchema.parse(binding.role),
    }));
  }

  // Gives a person their organisation role when a session is about to be created: Owner for the named owner, Member for anyone else on their first sign-in. Changes nothing for a person who already has a role, except raising the named owner back to Owner.
  async ensure(
    user: { id: string; email: string },
    origin: RequestOrigin,
  ): Promise<OrganisationRole> {
    const owner = user.email.toLowerCase() === this.config.ownerEmail.toLowerCase();
    return this.db.transaction().execute(async (trx) => {
      // Every role change takes this lock first, so overlapping sign-ins are written one after another and a raise to Owner is logged once. `no key update` does not block the organisation foreign-key check of an audit insert on another connection.
      const { id: orgId } = await trx
        .selectFrom('organisation')
        .select('id')
        .forNoKeyUpdate()
        .executeTakeFirstOrThrow();
      const bindingOf = () =>
        trx
          .selectFrom('role_binding')
          .select(['id', 'role'])
          .where('principal_type', '=', 'user')
          .where('principal_id', '=', user.id)
          .where('scope_type', '=', 'organisation')
          .executeTakeFirst();
      const binding = await bindingOf();
      const current = binding?.role as OrganisationRole | undefined;
      const wanted: OrganisationRole = owner ? 'Owner' : (current ?? 'Member');
      if (current === wanted) return current;

      if (binding) {
        await trx
          .updateTable('role_binding')
          .set({ role: wanted })
          .where('id', '=', binding.id)
          .execute();
      } else {
        const inserted = await trx
          .insertInto('role_binding')
          .values({
            org_id: orgId,
            principal_type: 'user',
            principal_id: user.id,
            scope_type: 'organisation',
            scope_id: orgId,
            role: wanted,
            created_by: null,
          })
          .onConflict((conflict) => conflict.doNothing())
          .returning('role')
          .executeTakeFirst();
        // Defensive only: every writer of a binding takes the organisation lock first, so no conflict is expected here. If one comes anyway, the stored binding stands and was logged by its writer.
        if (!inserted) return (await bindingOf())?.role as OrganisationRole;
      }
      await this.audit.record(
        {
          action: 'user_role_changed',
          outcome: 'success',
          actor: { kind: 'system', userId: null, credential: null },
          origin,
          target: { type: 'user', id: user.id },
          details: { from: current ?? null, to: wanted },
        },
        trx,
      );
      return wanted;
    });
  }
}
