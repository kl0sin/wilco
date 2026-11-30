import { subject } from '@casl/ability';
import {
  type BoardField,
  type CustomFieldType,
  type CustomValue,
  type DeliveryItem,
  type FieldOption,
  type FieldRole,
  type HorizonRole,
  type IdeaHealth,
  type IdeaRow,
  type IdeaShare,
  type Issue,
  shareOf,
  type Visibility,
} from '@wilco/contracts';
import { type Kysely, type SqlBool, sql } from 'kysely';
import { allowed } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { drifted, visibleProjectIds } from '../access/visible-projects.js';
import type { DB } from '../db/db.types.js';
import { httpsImage } from '../people/https-image.js';
import { newestUpdateOf } from '../issues/comment-rows.js';
import { countingLink } from '../issues/delivers.js';
import { childCounts } from '../issues/epic-rows.js';
import { listRows, toListItem } from '../issues/list-rows.js';

// The board's SQL (Ideas design, "API"; plan call 3): the rows, the pitch, the shares, and the idea's delivery with the transparency exception. Reads only.

/** The most open ideas the board answers at once; past it the answer says `truncated` (Ideas design, approach I). */
export const OPEN_CAP = 1000;
/** How long a done idea stays on the board. */
const DONE_DAYS = 90;
const PITCH_MAX = 280;

// Lines that start a block other than a paragraph, at the start of a description or under a paragraph's line.
const NOT_PARAGRAPH = [
  /^ {0,3}#{1,6}(\s|$)/, // a heading
  /^ {0,3}(```|~~~)/, // a fence
  /^ {0,3}>/, // a quote
  /^ {0,3}([-*_])( *\1){2,} *$/, // a rule
];
const FIRST_ONLY = [
  /^ {0,3}([-*+]|\d{1,9}[.)])(\s|$)/, // a list item
  /^( {4}|\t)/, // indented code
  /^ {0,3}</, // HTML
];
const SETEXT = /^ {0,3}(=+|-+) *$/;

/** The pitch (Ideas design, "The idea's own fields"): the description's first top-level block when it is a paragraph, its text with marks dropped and its lines joined, at most 280 characters; empty when the first block is anything else or there is none. ponytail: a first-block reader for the paragraph rules the editor writes, not a whole Markdown parser (the API has none, and the plan takes no new dependency); add one if a pitch is ever measured wrong. */
export function pitchOf(description: string): string {
  const lines = description.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() !== '');
  if (start < 0) return '';
  const first = lines[start] ?? '';
  if ([...NOT_PARAGRAPH, ...FIRST_ONLY].some((rule) => rule.test(first))) return '';
  const block: string[] = [];
  for (const line of lines.slice(start)) {
    if (line.trim() === '') break;
    // A paragraph underlined is a heading.
    if (block.length > 0 && SETEXT.test(line)) return '';
    if (block.length > 0 && NOT_PARAGRAPH.some((rule) => rule.test(line))) break;
    block.push(line.trim());
  }
  // An escaped character is kept aside first, so no mark rule reads it.
  const escaped: string[] = [];
  const text = block
    .join(' ')
    .replace(/\\([!-/:-@[-`{-~])/g, (_, char: string) => `\uE000${escaped.push(char) - 1}\uE001`)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<(https?:\/\/[^>\s]+)>/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(\*|_)(.+?)\1/g, '$2')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/\uE000(\d+)\uE001/g, (_, i: string) => escaped[Number(i)] ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length <= PITCH_MAX ? text : `${text.slice(0, PITCH_MAX - 1).trimEnd()}…`;
}

export type ShareCounts = { todo: number; inProgress: number; done: number; doneWeekAgo: number };
const NOTHING: IdeaShare = {
  attached: false,
  empty: false,
  done: 0,
  inProgress: 0,
  doneWeekAgo: 0,
};

/** An idea's share as the board answers it: whole percentages by `shareOf`'s rule, never the counts (the transparency exception). `undefined`: no counting link. */
export function shareFrom(counts: ShareCounts | undefined): IdeaShare {
  if (!counts) return NOTHING;
  const share = shareOf(counts);
  if (!share) return { ...NOTHING, attached: true, empty: true };
  const all = counts.todo + counts.inProgress + counts.done;
  const weekAgo = shareOf({
    todo: all - counts.doneWeekAgo,
    inProgress: 0,
    done: counts.doneWeekAgo,
  });
  return { attached: true, empty: false, ...share, doneWeekAgo: weekAgo?.done ?? 0 };
}

/** The shares of these ideas in one grouped statement (Ideas design, "The share"): each idea's delivery set, the standard work at the `from` end of its counting links and the live standard children of its counting epics, each issue once, in every project, visible or not; counted by category and done a week ago, answered as percentages only. An idea without a counting link to live work is absent from the counts and answered as nothing attached. */
export async function sharesOf(
  db: Kysely<DB>,
  ideaIds: readonly string[],
): Promise<Map<string, IdeaShare>> {
  if (ideaIds.length === 0) return new Map();
  const { rows } = await sql<{ idea_id: string } & ShareCounts>`
    with counting as (
      select l.to_issue_id as idea_id, w.id as work_id, w.project_id, wt.level
      from issue_link l
      join issue w on w.id = l.from_issue_id and w.deleted_at is null
      join issue_type wt on wt.id = w.type_id
      where l.to_issue_id = any(${[...ideaIds]}::uuid[]) and ${countingLink}
    ),
    delivery as (
      select idea_id, work_id as issue_id from counting where level = 'standard'
      union
      select c.idea_id, ch.id from counting c
      join issue ch on ch.project_id = c.project_id and ch.parent_id = c.work_id and ch.deleted_at is null
      join issue_type ct on ct.id = ch.type_id and ct.level = 'standard'
      where c.level = 'epic'
    )
    select a.idea_id,
      (count(*) filter (where s.category = 'todo'))::int as todo,
      (count(*) filter (where s.category = 'in_progress'))::int as "inProgress",
      (count(*) filter (where s.category = 'done'))::int as done,
      (count(*) filter (where s.category = 'done' and i.resolved_at <= now() - interval '7 days'))::int as "doneWeekAgo"
    from (select distinct idea_id from counting) a
    left join delivery d on d.idea_id = a.idea_id
    left join issue i on i.id = d.issue_id
    left join status s on s.id = i.status_id
    group by a.idea_id`.execute(db);
  const counted = new Map(rows.map(({ idea_id, ...counts }) => [idea_id, counts]));
  return new Map(ideaIds.map((id) => [id, shareFrom(counted.get(id))]));
}

type IdeaRowRaw = {
  id: string;
  number: number;
  title: string;
  description: string;
  custom_values: Record<string, CustomValue>;
  version: number;
  updated_at: Date;
  created_at: Date;
  status_id: string;
  status_name: string;
  status_category: string;
  status_color: string;
  status_resolutions: string[];
  owner_id: string | null;
  owner_name: string | null;
  owner_image: string | null;
  reporter_id: string;
  reporter_name: string;
  reporter_image: string | null;
  update_id: string | null;
  update_body: string | null;
  update_health: string | null;
  update_edited_at: Date | null;
  update_at: Date | null;
  update_author_id: string | null;
  update_author_name: string | null;
  update_author_image: string | null;
  done_note: string | null;
  done_at: Date | null;
  done_by_id: string | null;
  done_by_name: string | null;
  done_by_image: string | null;
  last_comment_at: Date | null;
  open: boolean;
};

/** The board's ideas in one statement: every live open idea of the project by rank (one more than `OPEN_CAP`, to say `truncated`), then the done ones of the last 90 days, or the one idea `ideaId`; each with its stage, owner, who raised it, its newest live update (`newestUpdateOf`), a done idea's newest transition note, and the time of its newest live comment that is not an update. */
export async function ideaRowsOf(
  db: Kysely<DB>,
  from: { projectId: string } | { ideaId: string },
): Promise<IdeaRowRaw[]> {
  const picked =
    'ideaId' in from
      ? sql`select id, rank, resolved_at is null as open from issue where id = ${from.ideaId}::uuid`
      : sql`(select id, rank, true as open from issue
              where project_id = ${from.projectId}::uuid and deleted_at is null and resolved_at is null
              order by rank limit ${OPEN_CAP + 1})
            union all
            (select id, rank, false from issue
              where project_id = ${from.projectId}::uuid and deleted_at is null and resolved_at is not null
                and resolved_at >= now() - make_interval(days => ${DONE_DAYS}))`;
  const { rows } = await sql<IdeaRowRaw>`
    with picked as (${picked})
    select i.id, i.number, i.title, i.description, i.custom_values, i.version, i.updated_at, i.created_at,
      s.id as status_id, s.name as status_name, s.category as status_category, s.color as status_color,
      s.resolutions as status_resolutions,
      o.id as owner_id, o.name as owner_name, o.image as owner_image,
      r.id as reporter_id, r.name as reporter_name, r.image as reporter_image,
      u.id as update_id, u.body as update_body, u.health as update_health, u.edited_at as update_edited_at,
      u.occurred_at as update_at, ua.id as update_author_id, ua.name as update_author_name,
      ua.image as update_author_image,
      d.note as done_note, d.occurred_at as done_at, da.id as done_by_id, da.name as done_by_name,
      da.image as done_by_image,
      (select max(e.occurred_at) from issue_event e join issue_comment c on c.id = e.comment_id
        where e.issue_id = i.id and e.kind = 'commented' and c.health is null and c.deleted_at is null
      ) as last_comment_at,
      picked.open
    from picked
    join issue i on i.id = picked.id
    join status s on s.id = i.status_id
    join "user" r on r.id = i.reporter_id
    left join "user" o on o.id = i.assignee_id
    left join lateral ${newestUpdateOf(sql.ref('i.id'))} u on true
    left join "user" ua on ua.id = u.author_id
    left join lateral (
      select e.meta->>'note' as note, e.occurred_at, e.actor_id from issue_event e
      where not picked.open and e.issue_id = i.id and e.kind = 'transitioned'
      order by e.occurred_at desc, e.id desc
      limit 1
    ) d on true
    left join "user" da on da.id = d.actor_id
    order by picked.open desc, picked.rank`.execute(db);
  return rows;
}

const person = (id: string, name: string | null, image: string | null) => ({
  id,
  name: name ?? '',
  image: httpsImage(image),
});

/** One board row, its custom values those of the fields the board shows. */
export function toIdeaRow(
  row: IdeaRowRaw,
  projectKey: string,
  shownIds: ReadonlySet<string>,
  delivery: IdeaShare,
): IdeaRow {
  return {
    key: `${projectKey}-${row.number}`,
    title: row.title,
    pitch: pitchOf(row.description),
    status: {
      id: row.status_id,
      name: row.status_name,
      category: row.status_category as Issue['status']['category'],
      color: row.status_color,
      resolutions: row.status_resolutions,
    },
    owner: row.owner_id === null ? null : person(row.owner_id, row.owner_name, row.owner_image),
    raisedBy: person(row.reporter_id, row.reporter_name, row.reporter_image),
    customValues: Object.fromEntries(
      Object.entries(row.custom_values ?? {}).filter(([id]) => shownIds.has(id)),
    ),
    latestUpdate:
      row.update_id === null || row.update_at === null || row.update_author_id === null
        ? null
        : {
            id: row.update_id,
            health: row.update_health as IdeaHealth,
            body: row.update_body ?? '',
            author: person(row.update_author_id, row.update_author_name, row.update_author_image),
            occurredAt: row.update_at.toISOString(),
            editedAt: row.update_edited_at?.toISOString() ?? null,
          },
    doneWords:
      row.done_at === null || row.done_by_id === null
        ? null
        : {
            note: row.done_note,
            by: person(row.done_by_id, row.done_by_name, row.done_by_image),
            at: row.done_at.toISOString(),
          },
    delivery,
    lastCommentAt: row.last_comment_at?.toISOString() ?? null,
    updatedAt: row.updated_at.toISOString(),
    createdAt: row.created_at.toISOString(),
    version: row.version,
  };
}

// On the organisation's own Ideas, a project's own Ideas does not share its fields: the organisation's Ideas keeps changing them, and its people never learn that some project's Ideas uses one (Ideas per project design, "Fields", leak 4). The field commands' twin is in custom-field.service.ts.
const notProjectsIdeas = sql`and not (
  exists (select from project sp where sp.id = s.project_id and sp.kind = 'ideas' and sp.parent_id is null)
  and o.project_id in (select id from project where kind = 'ideas' and parent_id is not null))`;

/** The fields the board shows (switched on in it, not retired), in the organisation's order, with their look, role and option roles; `shared` when set up in another project too, and, given the reader's access, `sharedWith` naming those projects when the reader reads every one of them. */
export async function boardFieldsOf(
  db: Kysely<DB>,
  projectId: string,
  access?: Pick<Access, 'caller' | 'bindings'>,
): Promise<BoardField[]> {
  const found = await db
    .selectFrom('custom_field_project as s')
    .innerJoin('custom_field as f', 'f.id', 's.field_id')
    .select([
      'f.id',
      'f.name',
      'f.type',
      'f.options',
      'f.version',
      'f.retired_at',
      's.look',
      's.role',
      's.option_roles',
      sql<boolean>`exists (select from custom_field_project o
        where o.field_id = f.id and o.project_id <> s.project_id ${notProjectsIdeas})`.as('shared'),
      // The board read names the other projects only when the reader reads every one of them, so no project name reaches a reader who cannot read that project; the field commands' answers name none.
      (access
        ? sql<string[]>`case when not exists (select from custom_field_project o
            where o.field_id = f.id and o.project_id <> s.project_id ${notProjectsIdeas}
            and o.project_id not in (${visibleProjectIds(db, access)}))
          then array(select p.name from custom_field_project o join project p on p.id = o.project_id
            where o.field_id = f.id and o.project_id <> s.project_id ${notProjectsIdeas} order by p.name)
          else '{}' end`
        : sql<string[]>`'{}'::text[]`
      ).as('shared_with'),
    ])
    .where('s.project_id', '=', projectId)
    .where('s.enabled', '=', true)
    .where('f.retired_at', 'is', null)
    .orderBy('f.position')
    .orderBy('f.id')
    .execute();
  return found.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type as CustomFieldType,
    options: row.options as FieldOption[], // written only by CustomFieldService, in this shape
    version: row.version,
    retiredAt: row.retired_at?.toISOString() ?? null,
    look: row.look === 'scale' ? 'scale' : null,
    role: row.role as FieldRole | null,
    optionRoles: (row.option_roles ?? {}) as Record<string, HorizonRole>,
    shared: row.shared,
    sharedWith: row.shared_with,
  }));
}

/** The idea's delivery the reader may open, through the list's row reader: each counting link's live work in a project the reader sees, `allowed(read)` on each (a refusal means the SQL and the rules drifted), oldest link first; an epic with its children's counts, as the epic page has them. */
export async function visibleDelivery(
  db: Kysely<DB>,
  access: Access,
  ideaId: string,
): Promise<DeliveryItem[]> {
  const found = await listRows(db)
    .innerJoin('project', 'project.id', 'issue.project_id')
    .innerJoin('issue_link as l', 'l.from_issue_id', 'issue.id')
    .select([
      'project.key as project_key',
      'project.name as project_name',
      'project.visibility',
      'issue.project_id',
      'l.id as link_id',
    ])
    .where('l.to_issue_id', '=', ideaId)
    // The idea's work as an array, so the plan starts from `issue_link_delivers_to` and never hashes every issue (measured: 5.5 ms on 6,000 issues without it).
    .where(
      sql<SqlBool>`issue.id = any(array(select from_issue_id from issue_link
        where to_issue_id = ${ideaId}::uuid and kind = 'delivers' and removed_at is null))`,
    )
    .where(countingLink)
    .where('issue.deleted_at', 'is', null)
    .where('issue.project_id', 'in', visibleProjectIds(db, access))
    .orderBy('l.created_at')
    .orderBy('l.id')
    .execute();
  for (const row of found)
    if (
      !allowed(
        access.ability,
        'read',
        subject('Issue', {
          id: row.id,
          projectId: row.project_id,
          projectVisibility: row.visibility as Visibility,
        }),
      )
    )
      throw drifted('issue', row.id);
  const epics = new Map<string, string[]>();
  for (const row of found)
    if (row.type_level === 'epic')
      epics.set(row.project_id, [...(epics.get(row.project_id) ?? []), row.id]);
  const counts = new Map();
  for (const [projectId, ids] of epics)
    for (const [id, of] of await childCounts(db, projectId, ids)) counts.set(id, of);
  return found.map((row) => {
    const epic = row.type_level === 'epic';
    return {
      visible: true,
      level: epic ? 'epic' : 'standard',
      issue: toListItem(row, row.project_key),
      project: { key: row.project_key, name: row.project_name },
      children: epic ? (counts.get(row.id) ?? { todo: 0, inProgress: 0, done: 0 }) : null,
      linkId: row.link_id,
    };
  });
}

/** The transparency exception's one narrow statement (Ideas design, "The transparency exception, exactly"): of the idea's counting work in projects the reader cannot see, the titles of the live epics and whether any live standard issue is attached. Nothing else of a hidden row is selected, so nothing else can be answered. Without `allowed(read)`, which would rightly refuse these rows. */
export async function hiddenDelivery(
  db: Kysely<DB>,
  access: Access,
  ideaId: string,
): Promise<{ epicTitles: string[]; otherWork: boolean }> {
  const { rows } = await sql<{ title: string | null }>`
    select case when t.level = 'epic' then w.title end as title
    from issue_link l
    join issue w on w.id = l.from_issue_id and w.deleted_at is null
    join issue_type t on t.id = w.type_id
    where l.to_issue_id = ${ideaId}::uuid and ${countingLink}
      and w.project_id not in (${visibleProjectIds(db, access)})
    order by l.created_at, l.id`.execute(db);
  return {
    epicTitles: rows.flatMap((row) => (row.title === null ? [] : [row.title])),
    otherWork: rows.some((row) => row.title === null),
  };
}
