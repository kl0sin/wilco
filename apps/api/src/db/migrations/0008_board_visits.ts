import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// When each person last opened each project's board (phase 2 part B, decision 18). A person's own read marker, not history: no issue_event, no audit_log. The application role stamps the time and can change nothing else.
export function boardVisits(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        sql`
          create table board_visit (
            user_id uuid not null references "user"(id),
            project_id uuid not null references project(id),
            seen_at timestamptz not null default now(),
            primary key (user_id, project_id)
          )
        `,
        // The default privileges (0001) granted select, insert, update and delete; truncate is revoked too, though never granted, so the statement says the whole rule. The role keeps SELECT (an upsert reads its conflict target), inserts a visit with its time (the read's readAt: decision 18) and re-stamps the time. Which time is written is board.service.ts's rule, the one writer.
        sql`revoke insert, update, delete, truncate on board_visit from ${app}`,
        sql`grant insert (user_id, project_id, seen_at) on board_visit to ${app}`,
        sql`grant update (seen_at) on board_visit to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
