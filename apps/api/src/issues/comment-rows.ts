import type { Comment, IdeaHealth, Via } from '@wilco/contracts';
import { type Kysely, type SqlBool, sql } from 'kysely';
import type { DB } from '../db/db.types.js';
import { httpsImage } from '../people/https-image.js';
import { apiError } from '../http/api-error.js';
import { peopleById } from './history-rows.js';

// One body for a comment that is malformed, missing, of a deleted issue or of a hidden project, on every route (comments design, "The order of checks").
export const commentNotFound = () => apiError(404, 'comment_not_found', 'Comment not found');

/** The comments with these ids as the API answers them: author, body, version, editedAt from the row; time, channel and client from its `commented` event; `deleted` from its `comment_deleted` event; people read once. Ids with no row are absent. */
export async function readComments(
  db: Kysely<DB>,
  ids: readonly string[],
  issueKey: string,
): Promise<Map<string, Comment>> {
  if (ids.length === 0) return new Map();
  const [events, comments] = await Promise.all([
    db
      .selectFrom('issue_event')
      .select(['comment_id', 'kind', 'actor_id', 'via', 'client_name', 'occurred_at'])
      .where(sql<SqlBool>`comment_id = any(${ids}::uuid[])`)
      .where('kind', 'in', ['commented', 'comment_deleted'])
      .execute(),
    db
      .selectFrom('issue_comment')
      .select(['id', 'author_id', 'body', 'version', 'edited_at', 'deleted_at', 'health'])
      .where(sql<SqlBool>`id = any(${ids}::uuid[])`)
      .execute(),
  ]);
  const people = await peopleById(db, [
    ...comments.map((row) => row.author_id),
    ...events.flatMap((event) => (event.actor_id === null ? [] : [event.actor_id])),
  ]);
  const person = (id: string | null) => {
    const found = id === null ? undefined : people.get(id);
    if (!found) throw new Error('A comment names a person who cannot be read.');
    return { id: found.id, name: found.name, image: httpsImage(found.image) };
  };
  const eventOf = (id: string, kind: 'commented' | 'comment_deleted') => {
    const found = events.find((event) => event.comment_id === id && event.kind === kind);
    if (!found) throw new Error(`Comment ${id} has no ${kind} event.`);
    return found;
  };
  return new Map(
    comments.map((row): [string, Comment] => {
      const written = eventOf(row.id, 'commented');
      const removed = row.deleted_at === null ? null : eventOf(row.id, 'comment_deleted');
      return [
        row.id,
        {
          id: row.id,
          issueKey,
          author: person(row.author_id),
          occurredAt: written.occurred_at.toISOString(),
          via: written.via as Via,
          clientName: written.client_name,
          // The table keeps no text for a deleted comment already; said here too, so no answer can carry one.
          body: removed ? '' : row.body,
          version: row.version,
          editedAt: row.edited_at?.toISOString() ?? null,
          deleted: removed && {
            at: removed.occurred_at.toISOString(),
            by: person(removed.actor_id),
            via: removed.via as Via,
            clientName: removed.client_name,
          },
          health: row.health as IdeaHealth | null, // a status update's, kept when it is deleted
        },
      ];
    }),
  );
}
