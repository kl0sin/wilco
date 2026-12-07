import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// The text search (issue.service.ts, `text`): trigram indexes for ILIKE '%…%' on the titles and descriptions of live issues and the bodies of live comments, so a search no longer reads every text of the organisation (security review 2026-12-07). pg_trgm is a trusted extension, so the database's owner, the migration role, creates it. No grant changes: the application role reads the indexes through its SELECT.
export function textSearch(): Migration {
  return {
    async up(db) {
      const statements = [
        sql`create extension if not exists pg_trgm`,
        sql`create index issue_text_trgm on issue using gin (title gin_trgm_ops, description gin_trgm_ops) where deleted_at is null`,
        sql`create index issue_comment_body_trgm on issue_comment using gin (body gin_trgm_ops) where deleted_at is null`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
