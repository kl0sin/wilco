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
}
