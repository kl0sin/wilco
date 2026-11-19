import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

export function baseline(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        // Tables and sequences the migration role creates from now on are usable by the application role, which can never change the schema itself.
        sql`alter default privileges in schema public grant select, insert, update, delete on tables to ${app}`,
        sql`alter default privileges in schema public grant usage on sequences to ${app}`,
        // Kysely created its history table before this migration, so the default privileges above do not cover it.
        sql`grant select on kysely_migration to ${app}`,
        sql`
          create table organisation (
            id uuid primary key default uuidv7(),
            name text not null,
            settings jsonb not null default '{}',
            created_at timestamptz not null default now()
          )
        `,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
