import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// The organisation's settings change from a version, as a project's configuration does (decision 3): a change based on an old one is refused. The application role's table-wide rights on `organisation` (0001) cover the new column.
export function organisationVersion(): Migration {
  return {
    async up(db) {
      await sql`alter table organisation add column version integer not null default 1`.execute(db);
    },
  };
}
