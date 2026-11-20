import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// A project's one sentence, and the two indexes the project list reads through: history by project and time, and each person's open issues. Nothing about history's rules changes.
export function projectDescription(): Migration {
  return {
    async up(db) {
      const statements = [
        sql`alter table project add column description text check (description is null or char_length(description) <= 200)`,
        // The last change, the last 14 days and the last 30 days' people of one project are each one range of this index; actor_id rides along so the people need no table read.
        sql`create index issue_event_project on issue_event (project_id, occurred_at desc) include (actor_id)`,
        sql`create index issue_assignee_open on issue (assignee_id, project_id) where resolved_at is null and deleted_at is null`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
