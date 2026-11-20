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
  // History is append-only, so the role may not change it, not even one column, and may insert only the columns its grants name: a table-wide INSERT would let it choose the id and the time. Until a migration creates a table, to_regclass is null and both checks answer null, so an empty database passes. A database still at 0002 does not: there the application role still holds the table-wide INSERT on audit_log that the default privileges gave it, which 0003 narrows to columns, so an M2 install started before its migrations fails closed here, and the message says to run them.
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
        `DATABASE_URL must use the application role, not a role that can change ${table}. If wilco was just upgraded, run the migrations first (the \`migrate\` service) and start again.`,
      );
    }
  }
}
