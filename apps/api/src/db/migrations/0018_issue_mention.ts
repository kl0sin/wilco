import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Whom a text mentions (For you design, "Mentions", "On save, the server"; call 41): one row per person a comment or a description names in the reserved form, written in the same transaction as the text and only for a reader of the project who is not the author. A fact of the text, not history and not a notification: insert-only, checked against the current text when it is read (an edit that takes a mention out, or a deleted comment, stops it reaching without deleting the row). It depends on no table of 0017, so it applies with or without it.
export function issueMention(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        // `source` says what came with the mention when it was written: an assignment of the issue to that person, a move of the issue, neither, or a description. `occurred_at` is the database's now(), the transaction's time, as the text's own event has. `request_id` is the save's.
        sql`
          create table issue_mention (
            id uuid primary key default uuidv7(),
            issue_id uuid not null,
            project_id uuid not null references project(id),
            user_id uuid not null references "user"(id),
            author_id uuid not null references "user"(id),
            comment_id uuid,
            source text not null check (source in ('comment', 'comment_with_move', 'comment_with_assignment', 'description')),
            occurred_at timestamptz not null default now(),
            request_id uuid not null,
            foreign key (project_id, issue_id) references issue (project_id, id),
            foreign key (issue_id, comment_id) references issue_comment (issue_id, id),
            check ((source = 'description') = (comment_id is null))
          )
        `,
        // A person's mentions within the horizon (the read's drive), and a comment's (a deleted or edited comment checked at read time).
        sql`create index issue_mention_user on issue_mention (user_id, occurred_at desc)`,
        sql`create index issue_mention_comment on issue_mention (comment_id) where comment_id is not null`,
        // The default privileges (0001) granted select, insert, update and delete; truncate is revoked too, though never granted, so the statement says the whole rule. The role inserts a row through named columns, its id and time the database's, and never changes or deletes one.
        sql`revoke insert, update, delete, truncate on issue_mention from ${app}`,
        sql`grant insert (issue_id, project_id, user_id, author_id, comment_id, source, request_id) on issue_mention to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
