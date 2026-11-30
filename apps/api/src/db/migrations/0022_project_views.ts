import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Saved views (design 2026-11-30-wilco-views, "The table"): a page's filters saved under a name for everyone who reads the project. A removed view keeps its row (`removed_at`), so Undo brings back the same id and Settings › Changes still names it.
export function projectViews(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        sql`
          create table project_view (
            id uuid primary key default gen_random_uuid(),
            project_id uuid not null references project(id),
            page text not null check (page in ('issues', 'backlog', 'board', 'ideas')),
            name text not null check (char_length(name) between 1 and 60),
            query text not null check (char_length(query) <= 4000),
            position int not null,
            version int not null default 1,
            created_by uuid not null references "user"(id),
            created_at timestamptz not null default now(),
            updated_by uuid not null references "user"(id),
            updated_at timestamptz not null default now(),
            removed_at timestamptz
          )
        `,
        sql`create unique index project_view_name on project_view (project_id, lower(name)) where removed_at is null`,
        sql`create index project_view_list on project_view (project_id, position) where removed_at is null`,
        // The default privileges (0001) granted select, insert, update and delete: the role keeps SELECT, inserts the named columns, updates what a view is, and never deletes (a removal is `removed_at`).
        sql`revoke insert, update, delete, truncate on project_view from ${app}`,
        sql`grant insert (project_id, page, name, query, position, created_by, updated_by) on project_view to ${app}`,
        sql`grant update (name, query, position, version, updated_by, updated_at, removed_at) on project_view to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
