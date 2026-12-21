import type {
  ConfigChange,
  ConfigChangePage,
  CustomField,
  DeletedIssueItem,
  FieldSwitch,
  IssueType,
  ProjectDetail,
  ProjectRole,
  ProjectSettings,
  Status,
} from '@wilco/contracts';

/** For specs only: Fleet (FLT) as its settings read, with the software template's types and statuses, every status reachable from any status, and four organisation fields, all switched off. Invented data. */
const id = (n: number) => `019aa0c0-0000-7000-8000-${String(n).padStart(12, '0')}`;

export const TASK: IssueType = { id: id(301), name: 'Task', icon: 'task', level: 'standard' };
export const BUG: IssueType = { id: id(302), name: 'Bug', icon: 'bug', level: 'standard' };
export const EPIC: IssueType = { id: id(303), name: 'Epic', icon: 'epic', level: 'epic' };

const status = (n: number, name: string, category: Status['category'], color: string): Status => ({
  id: id(n),
  name,
  category,
  color,
  resolutions: [],
});
export const TO_DO = status(401, 'To do', 'todo', 'st-todo');
export const REOPENED = status(402, 'Reopened', 'todo', 'st-reopened');
export const IN_PROGRESS = status(403, 'In progress', 'in_progress', 'st-progress');
export const CODE_REVIEW = status(404, 'Code review', 'in_progress', 'st-review');
export const READY_FOR_QA = status(405, 'Ready for QA', 'in_progress', 'st-readyqa');
export const IN_QA = status(406, 'In QA', 'in_progress', 'st-inqa');
export const DONE = status(407, 'Done', 'done', 'st-done');
export const CLOSED: Status = {
  ...status(408, 'Closed', 'done', 'st-closed'),
  resolutions: ['Duplicate', "Won't do", 'No repro'],
};
const STATUSES = [TO_DO, REOPENED, IN_PROGRESS, CODE_REVIEW, READY_FOR_QA, IN_QA, DONE, CLOSED];

const field = (
  n: number,
  name: string,
  type: CustomField['type'],
  options: CustomField['options'] = [],
): CustomField => ({
  id: id(n),
  name,
  type,
  options,
  version: 1,
  retiredAt: null,
});
export const customer = field(501, 'Customer', 'select', [
  { id: id(511), label: 'Northwind', color: 'st-review', retired: false },
  { id: id(512), label: 'Contoso Ltd', color: 'st-inqa', retired: false },
  { id: id(513), label: 'Fabrikam', color: 'st-closed', retired: true },
]);
export const due = field(502, 'Due', 'date');
export const reviewer = field(503, 'Reviewer', 'user');
export const needsDesign = field(504, 'Needs design', 'checkbox');
export const platforms = field(505, 'Platforms', 'multi_select', [
  { id: id(521), label: 'iOS', color: 'st-review', retired: false },
  { id: id(522), label: 'Android', color: 'st-done', retired: false },
  { id: id(523), label: 'Web', color: 'st-readyqa', retired: false },
]);
export const estimate = field(506, 'Estimate hours', 'number');
export const releaseNote = field(507, 'Release note', 'text');
/** A field retired from the organisation: kept, listed under Retired fields. */
export const region: CustomField = {
  ...field(508, 'Region', 'select', [
    { id: id(531), label: 'North', color: 'st-review', retired: false },
    { id: id(532), label: 'South', color: 'st-done', retired: false },
  ]),
  version: 3,
  retiredAt: '2026-11-13T10:00:00.000Z',
};
/** The organisation's fields as `GET /fields` answers them: active ones in their order, then retired ones. */
export const ORG_FIELDS: readonly CustomField[] = [
  customer,
  due,
  estimate,
  needsDesign,
  platforms,
  reviewer,
  releaseNote,
  region,
];
const off = (each: CustomField): FieldSwitch => ({
  field: each,
  enabled: false,
  required: false,
  typeIds: null,
});

export const FLEET_DETAIL: ProjectDetail = {
  id: id(100),
  key: 'FLT',
  name: 'Fleet',
  description: 'Driver app and offline sync for depots',
  visibility: 'organisation',
  kind: 'delivery',
  archivedAt: null,
  sprints: true,
  types: [TASK, BUG, EPIC],
  statuses: STATUSES,
  transitions: STATUSES.map((each, index) => ({
    id: id(600 + index),
    name: each.name,
    fromStatusId: null,
    toStatusId: each.id,
  })),
  fields: [],
  configVersion: 7,
  role: 'Admin',
};

export const FLEET_SETTINGS: ProjectSettings = {
  project: FLEET_DETAIL,
  inUse: { statuses: [TO_DO.id], types: [TASK.id] },
  fields: [customer, due, reviewer, needsDesign].map(off),
};

/** Fleet's settings as someone with this role in it reads them. */
export const settingsAs = (role: ProjectRole): ProjectSettings => ({
  ...FLEET_SETTINGS,
  project: { ...FLEET_DETAIL, role },
});

/** The same settings after a command: the answer carries the next version. */
export const answered = (
  settings: ProjectSettings,
  project: Partial<ProjectDetail> = {},
  rest: Partial<Omit<ProjectSettings, 'project'>> = {},
): ProjectSettings => ({
  ...settings,
  ...rest,
  project: {
    ...settings.project,
    configVersion: settings.project.configVersion + 1,
    ...project,
  },
});

export const refused = (status: number, code: string, extra: object = {}) => ({
  status,
  body: { statusCode: status, code, message: 'Refused.', ...extra },
});

const person = (n: number, name: string) => ({ id: id(n), name, image: null });
export const ANNA_REF = person(1, 'Anna K.');
export const JAN_REF = person(3, 'Jan S.');

/** One entry of Fleet's changes list, as `GET /projects/FLT/changes` answers it. */
export const changeEntry = (n: number, rest: Partial<ConfigChange> = {}): ConfigChange => ({
  id: String(n),
  occurredAt: '2026-11-21T10:48:00.000Z',
  actor: ANNA_REF,
  action: 'workflow_changed',
  subject: null,
  movedTo: null,
  fields: [],
  from: null,
  to: null,
  enabled: null,
  required: null,
  view: null,
  ...rest,
});

/** Fleet's latest changes, newest first: the first page, with more behind it. */
export const FLEET_CHANGES: ConfigChangePage = {
  items: [
    changeEntry(5, { action: 'status_retired', subject: 'Ready for QA', movedTo: 'In QA' }),
    changeEntry(4, {
      actor: JAN_REF,
      occurredAt: '2026-11-20T16:05:00.000Z',
      action: 'project_visibility_changed',
      from: 'organisation',
      to: 'private',
    }),
    changeEntry(3, {
      actor: null,
      occurredAt: '2026-11-17T09:05:00.000Z',
      action: 'statuses_reordered',
    }),
    changeEntry(2, {
      occurredAt: '2025-12-15T09:12:00.000Z',
      action: 'project_updated',
      fields: ['name', 'description'],
    }),
  ],
  nextCursor: 'page-2',
};

export const PIOTR_REF = person(2, 'Piotr');

/** One of Fleet's deleted issues as `GET /projects/FLT/deleted-issues` lists it: a bug deleted by Anna K., restorable, unless the rest says otherwise. */
export const deletedItem = (
  number: number,
  title: string,
  rest: Partial<DeletedIssueItem> & { at?: string; by?: DeletedIssueItem['deleted']['by'] } = {},
): DeletedIssueItem => {
  const { at = '2026-11-27T10:00:00.000Z', by = ANNA_REF, ...item } = rest;
  return {
    id: id(1000 + number),
    key: `FLT-${number}`,
    title,
    type: BUG,
    epicColor: null,
    deleted: { at, by },
    restorable: true,
    ...item,
  };
};
