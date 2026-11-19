import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import type { Caller, RequestOrigin } from '../access/caller.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { organisationId } from '../db/organisation.js';

export type AuditAction =
  | 'sign_in'
  | 'sign_in_rejected'
  | 'sign_out'
  | 'user_role_changed'
  | 'user_disabled'
  | 'user_enabled';

// People are referenced by id only: no email address or name goes into an entry, its details included.
export type AuditEntry = {
  action: AuditAction;
  outcome: 'success' | 'denied' | 'failed';
  actor: {
    kind: 'user' | 'system';
    userId: string | null;
    credential: Caller['credential'] | null;
  };
  origin: RequestOrigin;
  target?: { type: 'user'; id: string };
  details?: Record<string, unknown>;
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
