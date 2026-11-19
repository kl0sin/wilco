import type { Kysely } from 'kysely';
import type { DB } from './db.types.js';

// The id of the single organisation. Read on every call and never cached, so nothing reads the database when the application starts.
export async function organisationId(db: Kysely<DB>): Promise<string> {
  const [first, second] = await db.selectFrom('organisation').select('id').limit(2).execute();
  if (first === undefined)
    throw new Error('There is no organisation row. Run the migrate command.');
  if (second !== undefined) throw new Error('There is more than one organisation row.');
  return first.id;
}
