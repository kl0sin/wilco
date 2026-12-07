import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Whether the GitHub account that owns the connection's App is a person or an organisation (GitHub's `owner.type` in the manifest conversion): it picks the address of the installation's settings that "Manage on GitHub" opens (/settings/installations/<id> or /organizations/<org>/settings/installations/<id>). A private App installs only on its owner, so the installation's account is of the same type. Null for a connection made before this column: it says no more than it knew. The application role sets it with the connection.
export function codeAccountType(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        sql`alter table code_connection add column account_type text check (account_type in ('User', 'Organization'))`,
        sql`grant insert (account_type), update (account_type) on code_connection to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
