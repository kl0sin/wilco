import { generateNKeysBetween } from 'fractional-indexing';
import { type Insertable, type Kysely, type SqlBool, sql } from 'kysely';
import type { Caller } from '../access/caller.js';
import type { DB, IssueEvent } from '../db/db.types.js';
import { validationFailed } from '../http/api-error.js';
import { actorColumns, json } from './history-rows.js';
import { inBacklog } from './sprint-settle.js';

// The one order's arithmetic (part A's decisions 3 to 8), shared by the backlog's place and the board's move (part B, decision 13).

// A key longer than this is rewritten with the whole project's order (decision 8).
export const RANK_REBALANCE_LENGTH = 64;

export type Project = { id: string; key: string; visibility: string };
// The list a body moves issues into: a sprint, or the backlog (null).
export type Target = { id: string; number: number; name: string } | null;
export type Between = { low: string | null; high: string | null; words: string };

// Where the block goes (decisions 3, 4): the anchor's rank and its neighbour, both read under the project lock, among every row of the project but the moved ones (deleted rows keep their ranks: the unique key covers them). Null: no place was sent, the order is kept.
export async function neighbours(
  trx: Kysely<DB>,
  project: Project,
  ids: readonly string[],
  at: 'top' | 'bottom' | undefined,
  anchor: { field: 'before' | 'after'; number: number } | undefined,
  target: Target | undefined,
  // What "the backlog" holds: a project with sprints off has every open issue there (sprints switch design).
  backlog = inBacklog,
): Promise<Between | null> {
  const others = sql<SqlBool>`issue.project_id = ${project.id} and not (issue.id = any(${ids}::uuid[]))`;
  const below = async (rank: string) =>
    (
      await sql<{
        rank: string;
      }>`select rank from issue where ${others} and rank < ${rank} order by rank desc limit 1`.execute(
        trx,
      )
    ).rows[0]?.rank ?? null;
  const above = async (rank: string) =>
    (
      await sql<{
        rank: string;
      }>`select rank from issue where ${others} and rank > ${rank} order by rank limit 1`.execute(
        trx,
      )
    ).rows[0]?.rank ?? null;

  if (anchor) {
    const row = await trx
      .selectFrom('issue')
      .select('rank')
      .where('project_id', '=', project.id)
      .where('number', '=', anchor.number)
      .where('deleted_at', 'is', null)
      .where(sql<SqlBool>`not (id = any(${ids}::uuid[]))`)
      .executeTakeFirst();
    if (!row) throw validationFailed({ [anchor.field]: 'unknown' });
    const key = `${project.key}-${anchor.number}`;
    return anchor.field === 'before'
      ? { low: await below(row.rank), high: row.rank, words: `before ${key}` }
      : { low: row.rank, high: await above(row.rank), words: `after ${key}` };
  }
  if (at === undefined) return null;
  const inList = target
    ? sql<SqlBool>`issue.sprint_id = ${target.id} and issue.deleted_at is null`
    : backlog;
  const words = `${at} of ${target ? target.name : 'the backlog'}`;
  const { rows } = await sql<{ rank: string }>`
    select rank from issue where ${others} and ${inList}
    order by rank ${sql.raw(at === 'top' ? 'asc' : 'desc')} limit 1`.execute(trx);
  const edge = rows[0]?.rank;
  if (edge === undefined) {
    // An empty list: after the last issue of the whole order, where a new issue would go (decision 4).
    const last =
      (
        await sql<{
          rank: string;
        }>`select rank from issue where ${others} order by rank desc limit 1`.execute(trx)
      ).rows[0]?.rank ?? null;
    return { low: last, high: null, words };
  }
  return at === 'top'
    ? { low: await below(edge), high: edge, words }
    : { low: edge, high: await above(edge), words };
}

// Short, evenly spread keys for the whole project in its current order (decision 8): the order does not change, so no history and no version. ponytail: every row of the project in one statement; a window around the long keys if it is ever measured slow.
export async function rebalance(trx: Kysely<DB>, projectId: string): Promise<void> {
  const rows = await trx
    .selectFrom('issue')
    .select('id')
    .where('project_id', '=', projectId)
    .orderBy('rank')
    .execute();
  const keys = generateNKeysBetween(null, null, rows.length);
  await sql`
    update issue set rank = v.rank
    from unnest(${rows.map((row) => row.id)}::uuid[], ${keys}::text[]) as v(id, rank)
    where issue.id = v.id`.execute(trx);
}

// Issues as one block into one gap (decisions 7 and 8): when the rows strictly between the neighbours are exactly these issues in this order, they keep their keys (null); otherwise they get new keys, the project is rebalanced when one is past the limit, and the keys they end with are answered. ponytail: judged in the whole order, so a row of another list or a deleted row in the gap makes a move that changes nothing on screen write once (new keys, a rank row); the repeat is a no-op. Judge it within the target list if those rows ever matter.
export async function placeBlock(
  trx: Kysely<DB>,
  projectId: string,
  moving: readonly { id: string; rank: string }[],
  between: Between,
): Promise<string[] | null> {
  const ids = moving.map((row) => row.id);
  const { rows: inGap } = await sql<{ id: string }>`
    select id from issue
    where project_id = ${projectId}
      and (${between.low}::text is null or rank > ${between.low})
      and (${between.high}::text is null or rank < ${between.high})
    order by rank`.execute(trx);
  if (inGap.length === ids.length && inGap.every((row, i) => row.id === ids[i])) return null;
  const ranks = generateNKeysBetween(between.low, between.high, ids.length);
  await sql`
    update issue set rank = v.rank
    from unnest(${ids}::uuid[], ${ranks}::text[]) as v(id, rank)
    where issue.id = v.id`.execute(trx);
  if (!ranks.some((rank) => rank.length > RANK_REBALANCE_LENGTH)) return ranks;
  await rebalance(trx, projectId);
  const fresh = await trx
    .selectFrom('issue')
    .select(['id', 'rank'])
    .where(sql<SqlBool>`id = any(${ids}::uuid[])`)
    .execute();
  return moving.map((row) => fresh.find((issue) => issue.id === row.id)?.rank ?? row.rank);
}

// The ids of the rows directly before and after `rank` in the whole order (every row of the project, deleted ones included), null at an end: where an issue sat, recorded on its rank row before it moves so an Undo can put it back between the same two (undo design).
export type Place = { low: string | null; high: string | null };
export async function placeOf(trx: Kysely<DB>, projectId: string, rank: string): Promise<Place> {
  const { rows } = await sql<{ low: string | null; high: string | null }>`
    select
      (select id from issue where project_id = ${projectId} and rank < ${rank} order by rank desc limit 1) as low,
      (select id from issue where project_id = ${projectId} and rank > ${rank} order by rank limit 1) as high`.execute(
    trx,
  );
  return { low: rows[0]?.low ?? null, high: rows[0]?.high ?? null };
}

// The rank history row of one issue of a block, under the caller's request (decision 19); `meta` holds a block of one's old place, and an Undo's reference.
export function rankRow(
  caller: Caller,
  projectId: string,
  issue: { id: string; rank: string },
  rank: string,
  words: string,
  meta?: { between: Place; undoes?: string },
): Insertable<IssueEvent> {
  return {
    ...actorColumns(caller),
    issue_id: issue.id,
    project_id: projectId,
    kind: 'field_changed',
    field_key: 'rank',
    old_value: json(issue.rank),
    new_value: json(rank),
    old_display: null,
    new_display: words,
    ...(meta ? { meta: JSON.stringify(meta) } : {}),
  };
}
