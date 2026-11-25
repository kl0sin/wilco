import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Comments on issues (comments design, "Data"). A comment's text lives in issue_comment.body and nowhere else; its time, channel and client are those of its `commented` event, so they are not columns here.
export function issueComments(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        // `author_id` is the writer and drives permissions. `version` goes up by one on each edit that changes the body; a delete does not change it. `edited_at` is the last such edit. No created_at: the commented event's occurred_at is the comment's time. The (issue_id, id) unique key is the target of the events' composite foreign key.
        sql`
          create table issue_comment (
            id uuid primary key default uuidv7(),
            issue_id uuid not null,
            project_id uuid not null references project(id),
            author_id uuid not null references "user"(id),
            body text not null check (length(body) <= 50000),
            version integer not null default 1 check (version > 0),
            edited_at timestamptz,
            deleted_at timestamptz,
            deleted_by uuid references "user"(id),
            foreign key (project_id, issue_id) references issue (project_id, id),
            unique (issue_id, id),
            check ((deleted_at is null) = (deleted_by is null)),
            -- a deleted comment keeps no text; a live one is not empty (what counts as blank is the contract's alone)
            check (case when deleted_at is null then body <> '' else body = '' end)
          )
        `,
        // A deleted comment is final: nothing may change it again, text, version or the delete itself. It looks nothing up in public, so nothing placed there can stand in for it.
        sql`
          create function reject_deleted_comment_change() returns trigger language plpgsql set search_path = pg_catalog as $$
          begin
            raise exception 'A deleted comment cannot be changed.';
          end $$
        `,
        sql`
          create trigger issue_comment_stays_deleted before update on issue_comment
            for each row when (old.deleted_at is not null) execute function reject_deleted_comment_change()
        `,
        // The comment an event is about, of the event's own issue. A change event has none, which the composite key does not check (match simple).
        sql`alter table issue_event add column comment_id uuid`,
        sql`
          alter table issue_event add constraint issue_event_comment_fk
            foreign key (issue_id, comment_id) references issue_comment (issue_id, id)
        `,
        sql`
          alter table issue_event add constraint issue_event_comment_kind
            check ((kind in ('commented', 'comment_edited', 'comment_deleted')) = (comment_id is not null))
        `,
        sql`create index issue_event_comment on issue_event (comment_id) where comment_id is not null`,
        // The default privileges (0001) granted select, insert, update and delete; truncate is revoked too, though never granted, so the statement says the whole rule. The role writes a comment through named columns, edits and clears it through others, and never hard-deletes one or changes its author, issue or project.
        sql`revoke insert, update, delete, truncate on issue_comment from ${app}`,
        sql`grant insert (id, issue_id, project_id, author_id, body) on issue_comment to ${app}`,
        sql`grant update (body, version, edited_at, deleted_at, deleted_by) on issue_comment to ${app}`,
        // History stays insert-only (0003's trigger and grants); the role may name the comment of an event it writes.
        sql`grant insert (comment_id) on issue_event to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
