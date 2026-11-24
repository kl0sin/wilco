import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import type { Organisation, UpdateOrganisation } from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import { allowed, defineAbilityFor } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { liveBindings } from '../access/still-active.js';
import { AuditLogService, byCaller, Denied } from '../audit/audit-log.service.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { apiError, validationFailed } from '../http/api-error.js';
import { orgZone } from '../issues/sprint-settle.js';

// The organisation's name and time zone: read by every person with an organisation role (the guard lets no one else in), changed by Owners (`updateSettings`). The zone is the one `today`, sprint days and the board's days are counted in.
@Injectable()
export class OrganisationService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
  ) {}

  read(): Promise<Organisation> {
    return readOrganisation(this.db);
  }

  // The lock every role change takes first (membership.service.ts), then the caller's live bindings, `updateSettings` or a recorded 403, the version, the work and its entry in one transaction. The same values again write nothing, as every settings command does (decision 3).
  update(access: Access, body: UpdateOrganisation): Promise<Organisation> {
    return this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
        const org = await trx
          .selectFrom('organisation')
          .select(['id', 'name', 'version', sql<string | null>`settings->>'timeZone'`.as('zone')])
          .forNoKeyUpdate()
          .executeTakeFirstOrThrow();
        const ability = defineAbilityFor(
          access.caller,
          await liveBindings(trx, access.caller.userId),
        );
        const target = { type: 'organisation' as const, id: org.id };
        if (!allowed(ability, 'updateSettings', subject('Organisation', { id: org.id })))
          throw new Denied({
            action: 'organisation_updated',
            details: {},
            outcome: 'denied',
            ...byCaller(access.caller),
            target,
          });
        if (body.version !== org.version)
          throw apiError(
            409,
            'version_conflict',
            'The organisation has changed since you loaded it.',
            {
              version: org.version,
            },
          );
        const fields: ('name' | 'timeZone')[] = [];
        if (body.name !== undefined && body.name !== org.name) fields.push('name');
        if (body.timeZone !== undefined && body.timeZone !== org.zone) {
          // The contract asked the runtime; the days are counted by PostgreSQL, which would fall back to UTC for a zone it does not list (an offset such as +01:00).
          const known =
            await sql`select from pg_timezone_names where name = ${body.timeZone}`.execute(trx);
          if (known.rows.length === 0) throw validationFailed({ timeZone: 'invalid_value' });
          fields.push('timeZone');
        }
        if (fields.length > 0) {
          await trx
            .updateTable('organisation')
            .set((eb) => ({
              ...(fields.includes('name') ? { name: body.name } : {}),
              // Merged into settings, so whatever else they hold stays.
              ...(fields.includes('timeZone')
                ? {
                    settings: sql`settings || jsonb_build_object('timeZone', ${body.timeZone}::text)`,
                  }
                : {}),
              version: eb('version', '+', 1),
            }))
            .where('id', '=', org.id)
            .execute();
          await this.audit.record(
            {
              action: 'organisation_updated',
              details: { fields },
              outcome: 'success',
              ...byCaller(access.caller),
              target,
            },
            trx,
          );
        }
        return readOrganisation(trx);
      }),
    );
  }
}

// The zone in use, as `today` reads it: UTC until one is set.
async function readOrganisation(db: Kysely<DB>): Promise<Organisation> {
  return db
    .selectFrom('organisation')
    .select(['name', 'version', orgZone.as('timeZone')])
    .executeTakeFirstOrThrow();
}
