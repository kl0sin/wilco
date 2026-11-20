import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// A project's one sentence, and the indexes the project list reads through: history by project and time, each person's open issues, and the deleted issues. Nothing about history's rules changes.
export function projectDescription(): Migration {
  return {
    async up(db) {
      const statements = [
        sql`alter table project add column description text constraint project_description_length check (description is null or char_length(description) <= 200)`,
        // The last change, the last 14 days and the last 30 days' people of one project are each one range of this index; actor_id and issue_id ride along so the people, and the check that the issue is not deleted, need no read of the history table.
        sql`create index issue_event_project on issue_event (project_id, occurred_at desc) include (actor_id, issue_id)`,
        sql`create index issue_assignee_open on issue (assignee_id, project_id) where resolved_at is null and deleted_at is null`,
        // History of a deleted issue counts nowhere: the list skips it through this index, which holds the deleted issues only.
        sql`create index issue_deleted on issue (id) where deleted_at is not null`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
