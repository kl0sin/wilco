import type { Issue, IssueListItem, IssueType, Priority, Size } from '@wilco/contracts';
import type { Kysely } from 'kysely';
import type { DB } from '../db/db.types.js';
import { httpsImage } from '../people/https-image.js';

// The columns of an issue list row, for `list`, `search` and the link reads (links plan, decision 6), mapped by `toListItem` alone.
export const listRows = (db: Kysely<DB>) =>
  db
    .selectFrom('issue')
    .innerJoin('issue_type as type', 'type.id', 'issue.type_id')
    .innerJoin('status', 'status.id', 'issue.status_id')
    .leftJoin('user as assignee', 'assignee.id', 'issue.assignee_id')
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
    // Epics plan task 1.4 reads the epic, the sprint and the colour; until then a row answers no epic and no colour, and leaves its optional sprint out.
    parent: null,
    epicColor: null,
  };
}
