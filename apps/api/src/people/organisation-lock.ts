import { organisationRoleSchema } from '@wilco/contracts';
import type { Transaction } from 'kysely';
import { type AppAbility, type CallerBinding, defineAbilityFor } from '../access/ability.js';
import type { Caller } from '../access/caller.js';
import type { DB } from '../db/db.types.js';

// Takes the lock every role, disable or invitation change and every first binding starts with, so these changes run one after another. `no key update` does not block the organisation foreign-key check of an audit insert on another connection.
export const lockOrganisation = (trx: Transaction<DB>) =>
  trx.selectFrom('organisation').select('id').forNoKeyUpdate().executeTakeFirstOrThrow();

// Takes the organisation lock, then builds the caller's ability from their organisation role as stored now. A request that passed the guard and then waited on the lock must not use rights its caller lost meanwhile: a caller who is disabled or has no role by now gets an ability with no rules, so the action's own check refuses and logs it.
export async function lockedAbility(
  trx: Transaction<DB>,
  caller: Caller,
): Promise<{ orgId: string; ability: AppAbility }> {
  const { id: orgId } = await lockOrganisation(trx);
  const self = await trx
    .selectFrom('user')
    .innerJoin('role_binding', 'role_binding.principal_id', 'user.id')
    .select(['role_binding.role'])
    .where('user.id', '=', caller.userId)
    .where('user.kind', '=', 'internal')
    .where('user.disabled_at', 'is', null)
    .where('role_binding.principal_type', '=', 'user')
    .where('role_binding.scope_type', '=', 'organisation')
    .executeTakeFirst();
  const bindings: CallerBinding[] = self
    ? [{ scopeType: 'organisation', scopeId: orgId, role: organisationRoleSchema.parse(self.role) }]
    : [];
  return { orgId, ability: defineAbilityFor(caller, bindings) };
}
