import { sql, type Kysely } from 'kysely';

export class RoleGuardError extends Error {
  override name = 'RoleGuardError';
}

// A role that can create tables, schemas or temporary tables can change what the application sees, which only the migrate command may do.
export async function assertApplicationRole<T>(db: Kysely<T>): Promise<void> {
  const { rows } = await sql<{ can_create: boolean }>`
    select
      has_schema_privilege(current_user, 'public', 'CREATE')
      or has_database_privilege(current_user, current_database(), 'CREATE')
      or has_database_privilege(current_user, current_database(), 'TEMP') as can_create
  `.execute(db);
  if (rows[0]?.can_create !== false) {
    throw new RoleGuardError(
      'DATABASE_URL must use the application role, not a role that can create tables.',
    );
  }
  // The audit log is append-only. Until a migration creates it, to_regclass is null, the privilege check answers null, and an API that waits for migrations still starts.
  const audit = await sql<{ can_change: boolean }>`
    select coalesce(
      has_table_privilege(current_user, to_regclass('public.audit_log'), 'UPDATE, DELETE, TRUNCATE'),
      false
    ) as can_change
  `.execute(db);
  if (audit.rows[0]?.can_change !== false) {
    throw new RoleGuardError(
      'DATABASE_URL must use the application role, not a role that can change audit_log.',
    );
  }
}
