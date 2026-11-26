import { EPIC_COLORS, type EpicColor, type EpicRef } from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import type { Caller } from '../access/caller.js';
import type { DB } from '../db/db.types.js';
import { actorColumns } from './history-rows.js';

// The writers' half of the epics rule (epics design, "The rule"): every write of `parent_id` and `epic_color` goes through src/issues, so the settings level change and the import call these.

export type Epic = { id: string; number: number; title: string; color: EpicColor };

// The target of a parent write, read FOR SHARE so a type change or a delete of it waits for this transaction and this one for theirs. The row is locked alone, and its `deleted_at` and its type's level read in a second statement after the lock: a join would recheck the old type row after a wait and lose the row. `unknown`: missing, deleted or of another project; `not_epic`: live but of standard level.
export async function lockEpic(
  trx: Kysely<DB>,
  projectId: string,
  ref: { number: number } | { id: string },
): Promise<Epic | 'unknown' | 'not_epic'> {
  const locked = await trx
    .selectFrom('issue')
    .select('id')
    .where('project_id', '=', projectId)
    .$if('number' in ref, (query) => query.where('number', '=', 'number' in ref ? ref.number : 0))
    .$if('id' in ref, (query) => query.where('id', '=', 'id' in ref ? ref.id : ''))
    .forShare()
    .executeTakeFirst();
  if (!locked) return 'unknown';
  const row = await trx
    .selectFrom('issue')
    .innerJoin('issue_type', 'issue_type.id', 'issue.type_id')
    .select([
      'issue.number',
      'issue.title',
      'issue.epic_color',
      'issue.deleted_at',
      'issue_type.level',
    ])
    .where('issue.id', '=', locked.id)
    .executeTakeFirstOrThrow();
  if (row.deleted_at !== null) return 'unknown';
  if (row.level !== 'epic') return 'not_epic';
  return {
    id: locked.id,
    number: row.number,
    title: row.title,
    color: (row.epic_color ?? EPIC_COLORS[0]) as EpicColor,
  };
}

export const epicRef = (projectKey: string, epic: Epic): EpicRef => ({
  key: `${projectKey}-${epic.number}`,
  title: epic.title,
  color: epic.color,
});

// Each issue's level and its live epic by the read rule (the issue standard, the parent live and of epic level), read after the issues are locked.
export async function liveParents(
  trx: Kysely<DB>,
  ids: readonly string[],
): Promise<Map<string, { level: string; parent: Epic | null }>> {
  const { rows } = await sql<{
    id: string;
    level: string;
    parent_id: string | null;
    parent_number: number | null;
    parent_title: string | null;
    parent_color: string | null;
  }>`
    select i.id, t.level, p.id as parent_id, p.number as parent_number, p.title as parent_title, p.epic_color as parent_color
    from issue i
    join issue_type t on t.id = i.type_id
    left join issue p on p.id = i.parent_id and p.deleted_at is null and t.level = 'standard'
      and exists (select from issue_type pt where pt.id = p.type_id and pt.level = 'epic')
    where i.id = any(${ids}::uuid[])`.execute(trx);
  return new Map(
    rows.map((row) => [
      row.id,
      {
        level: row.level,
        parent:
          row.parent_id === null
            ? null
            : {
                id: row.parent_id,
                number: row.parent_number ?? 0,
                title: row.parent_title ?? '',
                color: (row.parent_color ?? EPIC_COLORS[0]) as EpicColor,
              },
      },
    ]),
  );
}

// The colour a new epic of the project gets: the first of the five no live, open epic has; when all are taken, the least used, the earliest on a tie. Two at once may pick the same one, which is harmless.
export async function nextEpicColor(trx: Kysely<DB>, projectId: string): Promise<EpicColor> {
  const { rows } = await sql<{ color: EpicColor }>`
    select c.color from unnest(${[...EPIC_COLORS]}::text[]) with ordinality as c(color, n)
    left join (
      select i.epic_color, count(*) as used from issue i join issue_type t on t.id = i.type_id
      where i.project_id = ${projectId}::uuid and i.deleted_at is null and i.resolved_at is null and t.level = 'epic'
      group by i.epic_color
    ) u on u.epic_color = c.color
    order by coalesce(u.used, 0), c.n
    limit 1`.execute(trx);
  return rows[0]?.color ?? EPIC_COLORS[0];
}

// Live issues still pointing at any of `epicIds` from an earlier time (an issue becoming an epic again) are let go: `parent_id` null, one `parent` row each, no version. One statement, so a child another command holds is rechecked after the wait and one given another epic meanwhile is left alone. The rows carry a reason, so an Undo never takes one for a person's move.
export async function letGoOldChildren(
  trx: Kysely<DB>,
  projectId: string,
  epicIds: readonly string[],
  caller: Caller,
): Promise<void> {
  if (epicIds.length === 0) return;
  const actor = actorColumns(caller);
  await sql`
    with gone as (
      update issue set parent_id = null
      where project_id = ${projectId}::uuid and parent_id = any(${epicIds}::uuid[]) and deleted_at is null
      returning issue.id, old.parent_id as old_parent
    )
    insert into issue_event (issue_id, project_id, actor_kind, actor_id, via, credential_kind, credential_id, client_name, request_id, kind, field_key, old_value, new_value, old_display, new_display, meta)
    select gone.id, ${projectId}::uuid, ${actor.actor_kind}, ${actor.actor_id}, ${actor.via}, ${actor.credential_kind}, ${actor.credential_id}, ${actor.client_name}, ${actor.request_id},
      'field_changed', 'parent', to_jsonb(gone.old_parent::text), null, project.key || '-' || epic.number, null, '{"reason":"epic_let_go"}'::jsonb
    from gone
    join issue epic on epic.id = gone.old_parent
    join project on project.id = epic.project_id
    order by gone.id`.execute(trx);
}

// A type turned from standard to epic in settings: no live issue uses it, so its issues are all deleted. Each gets a colour if it has none and loses its parent (no history row, as the level change writes none), so a restore brings it back as an epic; live issues still pointing at any of them are let go.
export async function typeBecameEpic(
  trx: Kysely<DB>,
  projectId: string,
  typeId: string,
  caller: Caller,
): Promise<void> {
  const color = await nextEpicColor(trx, projectId);
  const { rows } = await sql<{ id: string }>`
    update issue set epic_color = coalesce(epic_color, ${color}), parent_id = null
    where project_id = ${projectId}::uuid and type_id = ${typeId}::uuid
    returning id`.execute(trx);
  await letGoOldChildren(
    trx,
    projectId,
    rows.map((row) => row.id),
    caller,
  );
}

// The live child check of a type change from epic to standard, on issue_parent_list.
export async function hasLiveChild(
  trx: Kysely<DB>,
  projectId: string,
  epicId: string,
): Promise<boolean> {
  const { rows } = await sql<{ one: number }>`
    select 1 as one from issue
    where project_id = ${projectId}::uuid and parent_id = ${epicId}::uuid and deleted_at is null
    limit 1`.execute(trx);
  return rows.length > 0;
}
