import { Inject, Injectable } from '@nestjs/common';
import type { OrganisationRole, TemplateName } from '@wilco/contracts';
import type { Kysely } from 'kysely';
import type { Caller, RequestOrigin } from '../access/caller.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { organisationId } from '../db/organisation.js';

// What each action may carry in `details`. People are referenced by id only: no email address or name goes into an entry, its details included. Issue commands write no entry here: their record is `issue_event`.
export type AuditDetails = {
  sign_in: { method: 'google' | 'dev' };
  sign_in_rejected: {
    reason: 'domain_not_allowed' | 'user_disabled';
    method: 'google' | 'dev';
    hostedDomain?: string | null;
  };
  sign_out: Record<string, never>;
  user_role_changed: { from: OrganisationRole | null; to: OrganisationRole };
  user_disabled: Record<string, never>;
  user_enabled: Record<string, never>;
  project_created: { key: string; template?: TemplateName };
};
export type AuditAction = keyof AuditDetails;

type AuditEntryOf<A extends AuditAction> = {
  action: A;
  outcome: 'success' | 'denied' | 'failed';
  actor: {
    kind: 'user' | 'system';
    userId: string | null;
    credential: Caller['credential'] | null;
  };
  origin: RequestOrigin;
  target?: { type: 'user' | 'project'; id: string };
  details?: AuditDetails[A];
};
export type AuditEntry = { [A in AuditAction]: AuditEntryOf<A> }[AuditAction];

// The keys `record()` lets through for each action, checked at run time too, since a cast or an object spread can carry more than the type says.
export const AUDIT_DETAIL_KEYS: { readonly [A in AuditAction]: readonly string[] } = {
  sign_in: ['method'],
  sign_in_rejected: ['reason', 'method', 'hostedDomain'],
  sign_out: [],
  user_role_changed: ['from', 'to'],
  user_disabled: [],
  user_enabled: [],
  project_created: ['key', 'template'],
};

export function byCaller(caller: Caller): Pick<AuditEntry, 'actor' | 'origin'> {
  const { userId, credential, ...origin } = caller;
  return { actor: { kind: 'user', userId, credential }, origin };
}

@Injectable()
export class AuditLogService {
  constructor(@Inject(KYSELY) private readonly db: Kysely<DB>) {}

  // Pass the transaction as `executor` when there is one, so the entry stands or falls with the change it records.
  async record(entry: AuditEntry, executor: Kysely<DB> = this.db): Promise<void> {
    const allowedKeys = AUDIT_DETAIL_KEYS[entry.action];
    for (const key of Object.keys(entry.details ?? {}))
      if (!allowedKeys.includes(key))
        throw new Error(`Audit details of ${entry.action} may not carry the key ${key}.`);
    await executor
      .insertInto('audit_log')
      .values({
        org_id: await organisationId(executor),
        actor_id: entry.actor.userId,
        actor_kind: entry.actor.kind,
        via: entry.origin.via,
        credential_kind: entry.actor.credential?.kind ?? null,
        credential_id: entry.actor.credential?.id ?? null,
        ip: entry.origin.ip,
        user_agent: entry.origin.userAgent,
        action: entry.action,
        target_type: entry.target?.type ?? null,
        target_id: entry.target?.id ?? null,
        outcome: entry.outcome,
        request_id: entry.origin.requestId,
        details: JSON.stringify(entry.details ?? {}),
      })
      .execute();
  }
}
