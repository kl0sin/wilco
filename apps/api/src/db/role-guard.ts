import { sql, type Kysely } from 'kysely';

// A role that can create tables in `public` can also change the schema, which only the migrate command may do.
export async function assertApplicationRole(db: Kysely<unknown>): Promise<void> {
  const { rows } = await sql<{
    can_create: boolean;
  }>`select has_schema_privilege(current_user, 'public', 'CREATE') as can_create`.execute(db);
  if (rows[0]?.can_create !== false) {
    throw new Error(
      'DATABASE_URL must use the application role, not a role that can create tables.',
    );
  }
}
