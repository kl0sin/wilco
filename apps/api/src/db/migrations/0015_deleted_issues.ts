import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Deleted issues design, "Data": a project's deleted issues, newest first, for its Admins (`GET /projects/:key/deleted-issues`). Partial on deleted rows only, so it costs the live paths nothing; without it the list could walk a project's live issues to find a few deleted ones. 0004's `issue_deleted (id)` stays for the project list's activity anti-join. No grant changes.
export function deletedIssues(): Migration {
  return {
    async up(db) {
      await sql`
        create index issue_deleted_by_project on issue (project_id, deleted_at desc, id desc)
          where deleted_at is not null
      `.execute(db);
    },
  };
}
