import { type MentionSource, mentionsIn } from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import { projectIdIs, readersOf } from '../access/visible-projects.js';
import type { Caller } from '../access/caller.js';
import type { DB } from '../db/db.types.js';

/** How long before a comment an assignment or a move by its author still comes "with" it, in seconds (For you design, "With": five minutes; call 43). A provider, so the end-to-end module can set it. */
export const COMES_WITH = 'COMES_WITH';
export const COMES_WITH_SECONDS = 5 * 60;

/** The people a new text names that the old one did not (a description save, a comment's edit); all of them for a new comment. */
export const addedMentions = (text: string, before = ''): string[] => {
  const had = new Set(mentionsIn(before));
  return mentionsIn(text).filter((id) => !had.has(id));
};

/**
 * One `issue_mention` row per person in `ids` who reads the project now and is not the author (For you design, "On save, the server"), inside the text's own transaction, after its `mayRead`. Anyone else (another organisation's id, a disabled person, a person without access, the author) gets no row and refuses nothing: the text keeps the form as written. A comment's `source` is decided here, looking back only: an assignment of the issue to that person by the author with it, else a move of the issue by the author, in the same request or `comesWith` seconds before; imported rows never count.
 */
export async function writeMentionRows(
  trx: Kysely<DB>,
  {
    issueId,
    projectId,
    author,
    ids,
    commentId,
    comesWith = COMES_WITH_SECONDS,
  }: {
    issueId: string;
    projectId: string;
    author: Caller;
    ids: readonly string[];
    commentId: string | null;
    comesWith?: number;
  },
): Promise<void> {
  const others = ids.filter((id) => id !== author.userId);
  if (others.length === 0) return;
  const readers = await readersOf(trx, projectIdIs(trx, projectId))
    .where('user.id', 'in', others)
    .execute();
  if (readers.length === 0) return;
  const withIt =
    commentId === null
      ? []
      : await trx
          .selectFrom('issue_event')
          .select(['kind', sql<string | null>`new_value #>> '{}'`.as('person')])
          .where('issue_id', '=', issueId)
          .where('actor_id', '=', author.userId)
          .where('via', '<>', 'import')
          .where((eb) =>
            eb.or([
              eb('kind', '=', 'transitioned'),
              eb.and([eb('kind', '=', 'field_changed'), eb('field_key', '=', 'assignee')]),
            ]),
          )
          .where((eb) =>
            eb.or([
              eb('request_id', '=', author.requestId),
              eb('occurred_at', '>=', sql<Date>`now() - make_interval(secs => ${comesWith})`),
            ]),
          )
          .execute();
  const sourceFor = (person: string): MentionSource =>
    commentId === null
      ? 'description'
      : withIt.some((event) => event.kind === 'field_changed' && event.person === person)
        ? 'comment_with_assignment'
        : withIt.some((event) => event.kind === 'transitioned')
          ? 'comment_with_move'
          : 'comment';
  await trx
    .insertInto('issue_mention')
    .values(
      readers.map((reader) => ({
        issue_id: issueId,
        project_id: projectId,
        user_id: reader.id,
        author_id: author.userId,
        comment_id: commentId,
        source: sourceFor(reader.id),
        request_id: author.requestId,
      })),
    )
    .execute();
}
