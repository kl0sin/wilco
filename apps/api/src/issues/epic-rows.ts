import {
  type ChildCounts,
  EPIC_COLORS,
  type EpicColor,
  type EpicList,
  type EpicListQuery,
  type Issue,
  type StatusCategory,
} from '@wilco/contracts';
import { type Kysely, sql, type SqlBool } from 'kysely';
import * as z from 'zod';
import { containsPattern, prefixPattern } from '../db/like.js';
import type { DB } from '../db/db.types.js';
import { decodeCursor, encodeCursor } from '../http/cursor.js';
import { parseIssueKey } from './issue-key.js';

// The reads only an epic has (epics design, "Shares" and "GET /projects/:key/epics"). The writers of parents and colours live elsewhere in src/issues.

export const NO_CHILDREN: ChildCounts = Object.freeze({ todo: 0, inProgress: 0, done: 0 });
const COUNT_OF: Record<StatusCategory, keyof ChildCounts> = {
  todo: 'todo',
  in_progress: 'inProgress',
  done: 'done',
};

// The live children of standard level of each epic asked for, by status category: one grouped query on `issue_parent_list`. An epic with none is absent from the map.
export async function childCounts(
  db: Kysely<DB>,
  projectId: string,
  epicIds: readonly string[],
): Promise<Map<string, ChildCounts>> {
  const counts = new Map<string, ChildCounts>();
  if (epicIds.length === 0) return counts;
  const found = await db
    .selectFrom('issue as c')
    .innerJoin('issue_type as t', 't.id', 'c.type_id')
    .innerJoin('status as s', 's.id', 'c.status_id')
    .select(['c.parent_id', 's.category', sql<number>`count(*)::int`.as('n')])
    .where('c.project_id', '=', projectId)
    .where(sql<SqlBool>`c.parent_id = any(${[...epicIds]}::uuid[])`)
    .where('c.deleted_at', 'is', null)
    .where('t.level', '=', 'standard')
    .groupBy(['c.parent_id', 's.category'])
    .execute();
  for (const row of found) {
    if (row.parent_id === null) continue;
    const of = counts.get(row.parent_id) ?? { ...NO_CHILDREN };
    of[COUNT_OF[row.category as StatusCategory]] += row.n;
    counts.set(row.parent_id, of);
  }
  return counts;
}

// `[rank]` of the last epic sent. No NUL: PostgreSQL refuses it in text.
const epicCursor = z.tuple([z.string().regex(/^[^\0]+$/)]);

// The project's live epics that are not done, and done ones that still have an open live child of standard level, in the one order (rank alone, so the walk is `unique (project_id, rank)`), `text` as the issue list's, `epic` only the named ones (a key of another project, `none` or one that cannot exist matches nothing). The caller has checked the project is readable.
export async function epicList(
  db: Kysely<DB>,
  project: { id: string; key: string },
  { text, epic, cursor, limit }: EpicListQuery,
): Promise<EpicList> {
  const after = cursor === undefined ? undefined : decodeCursor(cursor, epicCursor);
  const numbers = (epic ?? []).flatMap((key) => {
    const parsed = parseIssueKey(key);
    return parsed?.projectKey === project.key ? [parsed.number] : [];
  });
  const found = await db
    .selectFrom('issue')
    .innerJoin('status', 'status.id', 'issue.status_id')
    .select([
      'issue.id',
      'issue.number',
      'issue.title',
      'issue.epic_color',
      'issue.rank',
      'status.id as status_id',
      'status.name as status_name',
      'status.category as status_category',
      'status.color as status_color',
      'status.resolutions as status_resolutions',
    ])
    .where('issue.project_id', '=', project.id)
    .where('issue.deleted_at', 'is', null)
    // The epic types as an array, not a join: the join's estimate walked the whole rank index under a hashed subplan, above jit_above_cost (about 150 ms of JIT a call on 20,000 issues).
    .where(
      sql<SqlBool>`issue.type_id = any(array(select id from issue_type where project_id = ${project.id}::uuid and level = 'epic'))`,
    )
    .where(
      sql<SqlBool>`(issue.resolved_at is null or exists (
        select from issue c join issue_type ct on ct.id = c.type_id
        where c.project_id = issue.project_id and c.parent_id = issue.id
          and c.deleted_at is null and c.resolved_at is null and ct.level = 'standard'))`,
    )
    .$if(text !== undefined, (query) =>
      query.where((eb) =>
        eb.or([
          eb('issue.title', 'ilike', containsPattern(text ?? '')),
          eb(
            sql<string>`${project.key} || '-' || issue.number`,
            'like',
            prefixPattern((text ?? '').toUpperCase()),
          ),
        ]),
      ),
    )
    .$if(epic !== undefined, (query) =>
      query.where(sql<SqlBool>`issue.number = any(${numbers}::int[])`),
    )
    .$if(after !== undefined, (query) => query.where('issue.rank', '>', after?.[0] ?? ''))
    .orderBy('issue.rank')
    .limit(limit + 1)
    .execute();
  const page = found.slice(0, limit);
  const counts = await childCounts(
    db,
    project.id,
    page.map((row) => row.id),
  );
  const last = page.at(-1);
  return {
    items: page.map((row) => ({
      key: `${project.key}-${row.number}`,
      title: row.title,
      color: (row.epic_color ?? EPIC_COLORS[0]) as EpicColor,
      status: {
        id: row.status_id,
        name: row.status_name,
        category: row.status_category as Issue['status']['category'],
        color: row.status_color,
        resolutions: row.status_resolutions,
      },
      children: counts.get(row.id) ?? NO_CHILDREN,
    })),
    nextCursor: found.length > limit && last ? encodeCursor([last.rank]) : null,
  };
}
