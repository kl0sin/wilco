import { sql } from 'kysely';
import { one, rows } from './db.js';

let serial = 0;

// One history row about a comment, as CommentService writes it: the actor's columns, the issue, the kind and the comment, and nothing else. With `at`, an import-style row (`source` set), whose occurred_at the stamp trigger keeps.
async function commentEvent(
  comment: { id: string; issue_id: string; project_id: string },
  kind: 'commented' | 'comment_edited' | 'comment_deleted',
  actorId: string,
  requestId: string | undefined,
  at: string | undefined,
): Promise<void> {
  const request = requestId === undefined ? sql`uuidv7()` : sql`${requestId}::uuid`;
  await rows(
    at === undefined
      ? sql`insert into issue_event (issue_id, project_id, actor_id, actor_kind, via, credential_kind, request_id, kind, comment_id)
          values (${comment.issue_id}::uuid, ${comment.project_id}::uuid, ${actorId}::uuid, 'user', 'web', 'session', ${request}, ${kind}, ${comment.id}::uuid)`
      : sql`insert into issue_event (issue_id, project_id, occurred_at, actor_id, actor_kind, via, request_id, kind, comment_id, source, external_id)
          values (${comment.issue_id}::uuid, ${comment.project_id}::uuid, ${at}::timestamptz, ${actorId}::uuid, 'user', 'import', ${request}, ${kind}, ${comment.id}::uuid, 'test', ${`comment-${++serial}`})`,
  );
}

/** Inserts a comment and its `commented` event (and `comment_edited` or `comment_deleted` events, the row updated to match) as `CommentService` will write them; `at` back-dates every event through an import-style row (`source` set, so the stamp trigger keeps `occurred_at`). Answers the comment's id. */
export async function seedComment(
  issueId: string,
  authorId: string,
  body: string,
  how: { edited?: true; deletedBy?: string; requestId?: string; at?: string } = {},
): Promise<string> {
  const comment = await one(sql<{ id: string; issue_id: string; project_id: string }>`
    insert into issue_comment (issue_id, project_id, author_id, body)
    select i.id, i.project_id, ${authorId}::uuid, ${body} from issue i where i.id = ${issueId}::uuid
    returning id, issue_id, project_id`);
  await commentEvent(comment, 'commented', authorId, how.requestId, how.at);
  if (how.edited) {
    await rows(
      sql`update issue_comment set body = ${`${body} (edited)`}, version = version + 1, edited_at = ${how.at ?? sql`now()`}::timestamptz where id = ${comment.id}::uuid`,
    );
    await commentEvent(comment, 'comment_edited', authorId, undefined, how.at);
  }
  if (how.deletedBy !== undefined) {
    await rows(
      sql`update issue_comment set body = '', deleted_at = ${how.at ?? sql`now()`}::timestamptz, deleted_by = ${how.deletedBy}::uuid where id = ${comment.id}::uuid`,
    );
    await commentEvent(comment, 'comment_deleted', how.deletedBy, undefined, how.at);
  }
  return comment.id;
}

/** An import-style change event on an earlier day, for the specs that must tell a comment's day from the issue's other days; `requestId` puts it in the request of a seeded comment. */
export async function seedChangeAt(
  issueId: string,
  actorId: string,
  at: string,
  requestId?: string,
): Promise<void> {
  const request = requestId === undefined ? sql`uuidv7()` : sql`${requestId}::uuid`;
  await rows(sql`
    insert into issue_event (issue_id, project_id, occurred_at, actor_id, actor_kind, via, request_id, kind, field_key, old_value, new_value, old_display, new_display, source, external_id)
    select i.id, i.project_id, ${at}::timestamptz, ${actorId}::uuid, 'user', 'import', ${request}, 'field_changed', 'priority',
      to_jsonb('medium'::text), to_jsonb('high'::text), 'Medium', 'High', 'test', ${`change-${++serial}`}
    from issue i where i.id = ${issueId}::uuid`);
}
