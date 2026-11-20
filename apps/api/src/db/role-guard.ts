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
  // History is append-only, so the role may not change it, not even one column, and may insert only the columns its grants name: a table-wide INSERT would let it choose the id and the time. Until a migration creates a table, to_regclass is null, both checks answer null, and an API that waits for migrations still starts.
  for (const table of ['audit_log', 'issue_event']) {
    const changeable = await sql<{ can_change: boolean }>`
      select coalesce(
        has_table_privilege(current_user, to_regclass(${'public.' + table}), 'INSERT, UPDATE, DELETE, TRUNCATE')
        or has_any_column_privilege(current_user, to_regclass(${'public.' + table}), 'UPDATE'),
        false
      ) as can_change
    `.execute(db);
    if (changeable.rows[0]?.can_change !== false) {
      throw new RoleGuardError(
        `DATABASE_URL must use the application role, not a role that can change ${table}.`,
      );
    }
  }
}
