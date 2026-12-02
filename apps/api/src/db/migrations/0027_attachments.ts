import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Attachments (design 2026-12-02-wilco-attachments, "What is stored"): one row per file on an issue, its bytes on the attachments volume under its id. A comment's files name their comment; a description's pictures are marked `in_description`. A held file (pasted into an open editor or an unsent comment) carries `held_until` until a save takes it. A picture keeps its stored size in pixels (`width`, `height`, null for any other file) so a reader reserves its box before it loads. A delete stamps `deleted_at`, `deleted_by` and the removal an Undo names; the bytes go after the Undo time and `purged_at` says so. Nothing that history points to is hard-deleted: the application role never deletes a row. issue_event gains nothing: `attachment_added` and `attachment_removed` exist since 0003.
export function attachments(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        sql`
          create table attachment (
            id uuid primary key default uuidv7(),
            issue_id uuid not null,
            project_id uuid not null,
            comment_id uuid,
            in_description boolean not null default false,
            uploader_id uuid not null references "user"(id),
            name text not null check (char_length(name) between 1 and 255),
            kind text not null check (kind in ('png', 'jpeg', 'gif', 'webp', 'pdf', 'mp4', 'webm', 'quicktime', 'text', 'csv', 'json', 'zip', 'office', 'svg', 'html')),
            size bigint not null check (size > 0),
            sha256 bytea not null check (octet_length(sha256) = 32),
            thumb boolean not null default false,
            width integer check (width > 0),
            height integer check (height > 0),
            added_at timestamptz not null default now(),
            held_until timestamptz,
            deleted_at timestamptz,
            deleted_by uuid references "user"(id),
            removal_id uuid,
            purged_at timestamptz,
            foreign key (project_id, issue_id) references issue (project_id, id),
            foreign key (issue_id, comment_id) references issue_comment (issue_id, id),
            check (purged_at is null or deleted_at is not null),
            check (removal_id is null or deleted_at is not null)
          )
        `,
        sql`create index attachment_issue on attachment (issue_id, added_at desc) where deleted_at is null and held_until is null`,
        sql`create index attachment_held on attachment (held_until) where held_until is not null and deleted_at is null`,
        sql`create index attachment_deleted on attachment (deleted_at) where deleted_at is not null and purged_at is null`,
        sql`create index attachment_comment on attachment (comment_id) where comment_id is not null`,
        // The default privileges (0001) granted select, insert, update and delete: the role keeps SELECT, adds a file through named columns, and changes only where it is used, whether it is held, its thumbnail, its delete and its purge. Never a delete.
        sql`revoke insert, update, delete, truncate on attachment from ${app}`,
        sql`grant insert (id, issue_id, project_id, comment_id, uploader_id, name, kind, size, sha256, thumb, width, height, held_until) on attachment to ${app}`,
        sql`grant update (comment_id, in_description, held_until, thumb, deleted_at, deleted_by, removal_id, purged_at) on attachment to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
