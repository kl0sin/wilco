import type {
  Issue,
  IssueListItem,
  IssueType,
  ProjectDetail,
  ProjectField,
  Status,
} from '@wilco/contracts';
import { ANNA } from '../session/testing';

/** For specs, and the styleguide's issue parts: Fleet as the software template makes it. */
const id = (n: number) => `019aa0c0-0000-7000-8000-000000000${n}`;
const STATUSES: [string, Status['category'], string, string[]][] = [
  ['To do', 'todo', 'st-todo', []],
  ['Reopened', 'todo', 'st-reopened', []],
  ['In progress', 'in_progress', 'st-progress', []],
  ['Code review', 'in_progress', 'st-review', []],
  ['Ready for QA', 'in_progress', 'st-readyqa', []],
  ['In QA', 'in_progress', 'st-inqa', []],
  ['Done', 'done', 'st-done', []],
  ['Closed', 'done', 'st-closed', ['Duplicate', "Won't do", 'No repro']],
];

export const FLEET: ProjectDetail = {
  id: id(100),
  key: 'FLT',
  name: 'Fleet',
  description: null,
  visibility: 'organisation',
  archivedAt: null,
  configVersion: 1,
  role: 'Admin',
  types: [
    { id: id(201), name: 'Task', icon: 'task', level: 'standard' },
    { id: id(202), name: 'Bug', icon: 'bug', level: 'standard' },
    { id: id(203), name: 'Epic', icon: 'epic', level: 'epic' },
  ],
  statuses: STATUSES.map(([name, category, color, resolutions], i) => ({
    id: id(301 + i),
    name,
    category,
    color,
    resolutions,
  })),
  transitions: STATUSES.map(([name], i) => ({
    id: id(401 + i),
    name,
    fromStatusId: null,
    toStatusId: id(301 + i),
  })),
  fields: [],
};

export function status(name: string): Status {
  const found = FLEET.statuses.find((row) => row.name === name);
  if (!found) throw new Error(`No status ${name}`);
  return found;
}

export function type(name: string): IssueType {
  const found = FLEET.types.find((row) => row.name === name);
  if (!found) throw new Error(`No type ${name}`);
  return found;
}

export function fleetIssue(overrides: Partial<Issue> = {}): Issue {
  const current = overrides.status ?? status('To do');
  return {
    id: id(500),
    key: 'FLT-449',
    projectKey: 'FLT',
    title: 'Sign-in loop with single sign-on',
    description: '',
    type: type('Bug'),
    status: current,
    resolution: null,
    assignee: null,
    reporter: { id: ANNA.user.id, name: 'Anna K.', image: null },
    priority: 'medium',
    labels: [],
    size: null,
    parentId: null,
    version: 3,
    createdVia: 'web',
    createdAt: '2026-11-10T09:00:00.000Z',
    updatedAt: '2026-11-10T09:00:00.000Z',
    resolvedAt: null,
    transitions: FLEET.transitions.filter((transition) => transition.toStatusId !== current.id),
    customValues: {},
    ...overrides,
  };
}

export function listItem(issue: Issue): IssueListItem {
  const { id, key, title, type, status, assignee, priority, size, updatedAt } = issue;
  return { id, key, title, type, status, assignee, priority, size, updatedAt };
}

/** Fleet's custom fields as an issue's project shows them (plan M7 decision 24), invented: one of each type, in the organisation's order. */
const fieldId = (n: number) => `019aa0c0-0000-7000-8000-000000000${700 + n}`;
const projectField = (
  n: number,
  name: string,
  type: ProjectField['type'],
  rest: Partial<ProjectField> = {},
): ProjectField => ({
  id: fieldId(n),
  name,
  type,
  options: [],
  required: false,
  typeIds: null,
  ...rest,
});
export const CUSTOMER = projectField(1, 'Customer', 'select', {
  required: true,
  options: [
    { id: fieldId(11), label: 'Northwind', color: 'st-review', retired: false },
    { id: fieldId(12), label: 'Contoso Ltd', color: 'st-inqa', retired: false },
    { id: fieldId(13), label: 'Tailspin', color: 'st-progress', retired: false },
    { id: fieldId(14), label: 'Fabrikam', color: 'st-closed', retired: true },
  ],
});
export const DUE = projectField(2, 'Due', 'date');
export const ESTIMATE = projectField(3, 'Estimate hours', 'number');
export const NEEDS_DESIGN = projectField(4, 'Needs design', 'checkbox');
export const PLATFORMS = projectField(5, 'Platforms', 'multi_select', {
  options: [
    { id: fieldId(21), label: 'iOS', color: 'st-review', retired: false },
    { id: fieldId(22), label: 'Android', color: 'st-done', retired: false },
    { id: fieldId(23), label: 'Web', color: 'st-readyqa', retired: false },
  ],
});
export const REVIEWER = projectField(6, 'Reviewer', 'user');
export const RELEASE_NOTE = projectField(7, 'Release note', 'text');
/** Shown for Bug alone. */
export const SEVERITY = projectField(8, 'Severity', 'text', { typeIds: [id(202)] });
export const FLEET_FIELDS: readonly ProjectField[] = [
  CUSTOMER,
  DUE,
  ESTIMATE,
  NEEDS_DESIGN,
  PLATFORMS,
  REVIEWER,
  RELEASE_NOTE,
];
