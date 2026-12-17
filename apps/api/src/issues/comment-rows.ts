import type { Comment, CommentVisibility, IdeaHealth, Via } from '@wilco/contracts';
import { type Kysely, type RawBuilder, type SqlBool, sql } from 'kysely';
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
      .where('kind', 'in', ['commented', 'comment_edited', 'comment_deleted'])
      .execute(),
    db
      .selectFrom('issue_comment as c')
      // A customer's comment carries the mark of the request's company (its short name, else its name), by where the text came from: it stays theirs after the person leaves the company or moves to another.
      .innerJoin('user as a', 'a.id', 'c.author_id')
      .innerJoin('issue as i', 'i.id', 'c.issue_id')
      .leftJoin('customer_company as cc', (join) =>
        join.onRef('cc.id', '=', 'i.customer_company_id').on('a.kind', '=', 'customer'),
      )
      .select([
        'c.id',
        'c.author_id',
        'c.body',
        'c.version',
        'c.edited_at',
        'c.deleted_at',
        'c.health',
        'c.visibility',
        sql<string | null>`coalesce(cc.short_name, cc.name)`.as('company'),
      ])
      .where(sql<SqlBool>`c.id = any(${ids}::uuid[])`)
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
      // Web and MCP edits write the same event (CommentService.edit); the newest says how the text now shown was saved.
      const edit = events
        .filter((event) => event.comment_id === row.id && event.kind === 'comment_edited')
        .reduce<(typeof events)[number] | null>(
          (newest, event) => (newest && newest.occurred_at >= event.occurred_at ? newest : event),
          null,
        );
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
          ...(edit === null
            ? {}
            : { edited: { via: edit.via as Via, clientName: edit.client_name } }),
          deleted: removed && {
            at: removed.occurred_at.toISOString(),
            by: person(removed.actor_id),
            via: removed.via as Via,
            clientName: removed.client_name,
          },
          health: row.health as IdeaHealth | null, // a status update's, kept when it is deleted
          visibility: row.visibility as CommentVisibility,
          customer: row.company === null ? null : { company: row.company },
        },
      ];
    }),
  );
}

/** The newest live status update of the issue `issueId` names (Ideas design, "Status updates"), as a subquery for a lateral join: the one whose `commented` event is newest, by its time then the event's id, never by the comment's own id, which a client may send. Walks `issue_comment_updates`; its columns are the comment's id, body, health, author_id and edited_at and the event's occurred_at. The one definition the board's reads and `newestUpdates` share. */
export const newestUpdateOf = (issueId: RawBuilder<unknown>) => sql`(
  select c.id, c.body, c.health, c.author_id, c.edited_at, e.occurred_at
  from issue_comment c
  join issue_event e on e.comment_id = c.id and e.kind = 'commented'
  where c.issue_id = ${issueId} and c.health is not null and c.deleted_at is null
  order by e.occurred_at desc, e.id desc
  limit 1
)`;

/** Each idea's newest live status update by `newestUpdateOf`. Ideas with no live update are absent. */
export async function newestUpdates(
  db: Kysely<DB>,
  ideaIds: readonly string[],
): Promise<Map<string, string>> {
  if (ideaIds.length === 0) return new Map();
  const { rows } = await sql<{ issue_id: string; comment_id: string }>`
    select i.id as issue_id, u.id as comment_id
    from unnest(${[...ideaIds]}::uuid[]) as i(id)
    cross join lateral ${newestUpdateOf(sql.ref('i.id'))} u`.execute(db);
  return new Map(rows.map((row) => [row.issue_id, row.comment_id]));
}
