import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// When a person last used wilco in a browser (connect and people design): the guard stamps it at most once an hour per person, and People shows it to Owners and Admins ("Seen today"). An assistant's use is not a visit: it shows as the person's assistant instead. Everyone who signed in before this column is given the latest of their sign-up and their sessions' last renewal, so nobody reads "Never signed in" on the day of the upgrade; a placeholder from an import (`placeholder-users.ts`) never signed in and stays null. The application role already updates `user`.
export function userLastSeen(_appRole: string): Migration {
  return {
    async up(db) {
      const statements = [
        sql`alter table "user" add column last_seen_at timestamptz`,
        sql`
          update "user" u set last_seen_at = greatest(
            u.created_at,
            (select max(s.updated_at) from session s where s.user_id = u.id)
          )
          where u.kind = 'internal' and u.email not like '%@placeholder.invalid'
        `,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
