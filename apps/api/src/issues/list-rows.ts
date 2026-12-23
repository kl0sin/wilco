import {
  EPIC_COLORS,
  type EpicColor,
  type EpicRef,
  type Issue,
  type IssueListItem,
  type IssueType,
  type Priority,
  type Size,
} from '@wilco/contracts';
import { type Kysely, type SelectQueryBuilder, sql, type SqlBool } from 'kysely';
import type { DB } from '../db/db.types.js';
import { httpsImage } from '../people/https-image.js';
import { requestTold } from '../service/request-hooks.js';
import { markOf, requestLive, wroteAfterDone } from '../service/request-reads.js';
import { today } from './sprint-settle.js';

// The read rule (epics design, "Reads"): a row's epic is its parent while that parent is live and of epic level, and only for a row of standard level, so a row that drifted out of the rule reads as no epic, never a wrong one. `parent_type.id` is set exactly when the row has an epic. Its key is the row's own project's (a parent is in the same project). Joined by `listRows` and `load`, and the epic filter's `none` reads it.
export function withEpic<O>(
  query: SelectQueryBuilder<DB & { type: DB['issue_type'] }, 'issue' | 'type', O>,
) {
  return query
    .leftJoin('issue as parent', (join) =>
      join
        .onRef('parent.id', '=', 'issue.parent_id')
        .on('parent.deleted_at', 'is', null)
        .on('type.level', '=', 'standard'),
    )
    .leftJoin('issue_type as parent_type', (join) =>
      join.onRef('parent_type.id', '=', 'parent.type_id').on('parent_type.level', '=', 'epic'),
    )
    .select([
      sql<string | null>`case when parent_type.id is not null then parent.id end`.as('epic_id'),
      sql<number | null>`case when parent_type.id is not null then parent.number end`.as(
        'epic_number',
      ),
      sql<string | null>`case when parent_type.id is not null then parent.title end`.as(
        'epic_title',
      ),
      sql<string | null>`case when parent_type.id is not null then parent.epic_color end`.as(
        'epic_color_of_parent',
      ),
      // The row's own colour, read only when the row is an epic.
      sql<string | null>`case when type.level = 'epic' then issue.epic_color end`.as('own_color'),
    ]);
}

// The open sprint only: an issue of an ended sprint, or of one whose last day passed and is not settled yet, is in the backlog (decision 24).
export const openSprint = sql<SqlBool>`(sprint.ended_at is null and sprint.end_date >= ${today})`;

type EpicColumns = {
  epic_number: number | null;
  epic_title: string | null;
  epic_color_of_parent: string | null;
};
// The tag of the row's epic, or null. Every writer that makes an epic gives it a colour (epics design, "The colour"); a tag falls back to the first, as the writers' own answers do (epics.ts), so no answer ever fails its contract.
export const epicRef = (row: EpicColumns, projectKey: string): EpicRef | null =>
  row.epic_number === null || row.epic_title === null
    ? null
    : {
        key: `${projectKey}-${row.epic_number}`,
        title: row.epic_title,
        color: (row.epic_color_of_parent ?? EPIC_COLORS[0]) as EpicColor,
      };

// The columns of an issue list row, for `list`, `search` and the link reads (links plan, decision 6), mapped by `toListItem` alone.
export const listRows = (db: Kysely<DB>) =>
  withEpic(db.selectFrom('issue').innerJoin('issue_type as type', 'type.id', 'issue.type_id'))
    .innerJoin('status', 'status.id', 'issue.status_id')
    .leftJoin('user as assignee', 'assignee.id', 'issue.assignee_id')
    // No sprint in a project with sprints off (sprints switch design).
    .leftJoin('sprint', (join) =>
      join
        .onRef('sprint.id', '=', 'issue.sprint_id')
        .on(openSprint)
        .on(sql<SqlBool>`(select p.sprints from project p where p.id = sprint.project_id)`),
    )
    // A customer's request carries its mark (Customer Service design, "Keeping requests in sight").
    .leftJoin('service_request as req', 'req.issue_id', 'issue.id')
    .leftJoin('customer_company as req_company', 'req_company.id', 'req.company_id')
    .select([
      sql<string | null>`coalesce(req_company.short_name, req_company.name)`.as('req_mark'),
      requestLive.as('req_live'),
      'req.created_at as req_created_at',
      'req.waiting_since as req_waiting_since',
      'req.first_reply_due_at as req_first_reply_due_at',
      'req.first_reply_minutes as req_first_reply_minutes',
      'req.solve_due_at as req_solve_due_at',
      'req.solve_minutes as req_solve_minutes',
      'req.clock as req_clock',
      'issue.resolved_at as req_resolved_at',
      'issue.resolution as req_resolution',
      requestTold('req', 'issue').as('req_told'),
      wroteAfterDone('req', 'issue').as('req_wrote_after_done'),
    ])
    .select([
      'issue.id',
      'issue.number',
      'issue.title',
      'issue.priority',
      'issue.labels',
      'issue.size',
      'issue.updated_at',
      'type.id as type_id',
      'type.name as type_name',
      'type.icon as type_icon',
      'type.level as type_level',
      'status.id as status_id',
      'status.name as status_name',
      'status.category as status_category',
      'status.color as status_color',
      'status.resolutions as status_resolutions',
      'assignee.id as assignee_id',
      'assignee.name as assignee_name',
      'assignee.image as assignee_image',
      'sprint.number as sprint_number',
      'sprint.name as sprint_name',
    ]);
export type ListRow = Awaited<ReturnType<ReturnType<typeof listRows>['execute']>>[number];

export function toListItem(row: ListRow, projectKey: string): IssueListItem {
  return {
    id: row.id,
    key: `${projectKey}-${row.number}`,
    title: row.title,
    type: {
      id: row.type_id,
      name: row.type_name,
      icon: row.type_icon,
      level: row.type_level as IssueType['level'],
    },
    status: {
      id: row.status_id,
      name: row.status_name,
      category: row.status_category as Issue['status']['category'],
      color: row.status_color,
      resolutions: row.status_resolutions,
    },
    assignee:
      row.assignee_id === null
        ? null
        : {
            id: row.assignee_id,
            name: row.assignee_name ?? '',
            image: httpsImage(row.assignee_image),
          },
    priority: row.priority as Priority,
    labels: row.labels,
    size: row.size as Size | null,
    updatedAt: row.updated_at.toISOString(),
    parent: epicRef(row, projectKey),
    epicColor: row.own_color as EpicColor | null,
    sprint:
      row.sprint_number === null || row.sprint_name === null
        ? null
        : { number: row.sprint_number, name: row.sprint_name },
    customer: markOf(row),
  };
}
