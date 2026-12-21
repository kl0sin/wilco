import type {
  BoardField,
  ChildCounts,
  CustomValue,
  DeliveryItem,
  EpicRef,
  IdeaState,
  IssueListItem,
  ProjectListItem,
  IdeasBoard,
  Issue,
  ProjectDetail,
  ProjectField,
} from '@wilco/contracts';
import { ACTIVITY_DAYS } from '@wilco/contracts';
import { IDEA_FIELDS, IDEA_PEOPLE, STAGES, ideaNumbered, ideasBoard } from './testing';

/** For the idea's page (delivery 4): the prototype's ideas 3, 21, 5 and 11 as the issue page reads them (`GET /issues/IDEA-n`, `GET /projects/IDEA`, `GET /ideas/IDEA-n`) on Friday 27 November 2026, with every field the prototype gives them. Invented data only. */

const id = (n: number) => `019aa0c0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const F = IDEA_FIELDS;

/** The board's fields, Customers with the prototype's customers as options. */
export const PAGE_FIELDS: Record<keyof typeof IDEA_FIELDS, BoardField> = {
  ...F,
  customers: {
    ...F.customers,
    options: ['Alder Parcel', 'Brackwater Foods', 'Farrow Home'].map((label, at) => ({
      id: id(870 + at),
      label,
      color: 'st-todo',
      retired: false,
    })),
  },
};
const P = PAGE_FIELDS;
const pick = (field: BoardField, label: string) =>
  field.options.find((option) => option.label === label)!.id;

const IDEA_TYPE = { id: id(950), name: 'Idea', icon: 'idea', level: 'standard' } as const;
const asProjectField = (field: BoardField): ProjectField => ({
  id: field.id,
  name: field.name,
  type: field.type,
  options: field.options,
  required: false,
  typeIds: null,
});

/** `GET /projects/IDEA` for a person on the board (a Member binding). */
export const IDEA_PROJECT: ProjectDetail = {
  id: id(120),
  key: 'IDEA',
  name: 'Ideas',
  description: null,
  visibility: 'organisation_read',
  kind: 'ideas',
  archivedAt: null,
  sprints: false,
  configVersion: 1,
  role: 'Member',
  types: [IDEA_TYPE],
  statuses: Object.values(STAGES),
  transitions: Object.values(STAGES).map((stage, at) => ({
    id: id(960 + at),
    name: stage.name,
    fromStatusId: null,
    toStatusId: stage.id,
  })),
  fields: Object.values(P).map(asProjectField),
};
/** The same project for Ewa N., an organisation Member left off the board. */
export const IDEA_PROJECT_READER: ProjectDetail = { ...IDEA_PROJECT, role: 'Viewer' };

/** `GET /ideas` with the page's fields. */
export const pageBoard = (overrides: Partial<IdeasBoard> = {}): IdeasBoard =>
  ideasBoard({ fields: Object.values(P), ...overrides });

interface Extra {
  description: string;
  values: Partial<Record<keyof typeof IDEA_FIELDS, CustomValue>>;
}
const EXTRA: Record<3 | 21 | 5 | 11, Extra> = {
  3: {
    description:
      'The driver app keeps the day’s stops, photos and signatures, and sends them the moment signal is back.\n\nDrivers lose signal in tunnels, underground car parks and the basement of two depots. Today the app stops, the driver writes the stop on paper, and the office types it in at night. Failed and late scans are our largest source of customer complaints after missed windows.\n\nFor whom: every driver on parcel and grocery rounds, and the office staff who retype the paper notes. Alder Parcel has named it in their contract review.',
    values: {
      category: pick(P.category, 'Large bet'),
      confidence: pick(P.confidence, 'High'),
      goal: 'Fewer failed deliveries',
      segments: [pick(P.segments, 'Parcel carriers'), pick(P.segments, 'Grocery')],
      customers: [pick(P.customers, 'Alder Parcel'), pick(P.customers, 'Brackwater Foods')],
      start: '2026-10-26',
      target: '2027-01-29',
    },
  },
  21: {
    description:
      'The driver takes a return at the door and the label prints at the depot before the van is back.',
    values: {
      category: pick(P.category, 'New feature'),
      segments: [pick(P.segments, 'Retail')],
      customers: [pick(P.customers, 'Farrow Home')],
    },
  },
  5: {
    description:
      'The next day’s routes arrive from the planning system on their own; nobody pastes a spreadsheet at six in the morning.',
    values: {
      category: pick(P.category, 'Unblocks the team'),
      confidence: pick(P.confidence, 'High'),
    },
  },
  11: {
    description: 'Each depot prints the delivery notes for the day so drivers carry paper copies.',
    values: {},
  },
};

/** `GET /issues/IDEA-n`: the board's row as the issue it is, with the prototype's fields and description. */
export function ideaIssue(n: 3 | 21 | 5 | 11, overrides: Partial<Issue> = {}): Issue {
  const row = ideaNumbered(n);
  const extra = EXTRA[n];
  const values: Record<string, CustomValue> = { ...row.customValues };
  for (const [role, value] of Object.entries(extra.values))
    values[P[role as keyof typeof P].id] = value;
  return {
    id: id(1000 + n),
    key: row.key,
    projectKey: 'IDEA',
    title: row.title,
    description: extra.description,
    type: IDEA_TYPE,
    status: row.status,
    resolution: null,
    assignee: row.owner,
    reporter: row.raisedBy,
    priority: 'medium',
    labels: [],
    size: null,
    parentId: null,
    parent: null,
    epicColor: null,
    children: null,
    version: 2,
    createdVia: 'web',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    resolvedAt: row.status.category === 'done' ? (row.doneWords?.at ?? row.updatedAt) : null,
    transitions: IDEA_PROJECT.transitions.filter((each) => each.toStatusId !== row.status.id),
    customValues: values,
    sprint: null,
    projectKind: 'ideas',
    delivers: null,
    ...overrides,
  };
}

/** The delivery projects' statuses, as Dispatch and Depot floor have them. */
export const WORK_STATUSES = {
  todo: { id: id(1101), name: 'To do', category: 'todo', color: 'st-todo', resolutions: [] },
  progress: {
    id: id(1102),
    name: 'In progress',
    category: 'in_progress',
    color: 'st-progress',
    resolutions: [],
  },
  done: { id: id(1103), name: 'Done', category: 'done', color: 'st-done', resolutions: [] },
} satisfies Record<string, Issue['status']>;
const WORK_TYPES = {
  epic: { id: id(1110), name: 'Epic', icon: 'epic', level: 'epic' },
  task: { id: id(1111), name: 'Task', icon: 'task', level: 'standard' },
  bug: { id: id(1112), name: 'Bug', icon: 'bug', level: 'standard' },
} satisfies Record<string, Issue['type']>;
const PROJECTS = {
  DSP: { key: 'DSP', name: 'Dispatch' },
  DPF: { key: 'DPF', name: 'Depot floor' },
};

/** One epic or issue of a delivery project (the prototype's WORK), as the issue list answers it. `n` makes its id. */
export function workItem(
  n: number,
  key: string,
  title: string,
  kind: keyof typeof WORK_TYPES,
  status: keyof typeof WORK_STATUSES,
  color: EpicRef['color'] | null = null,
): IssueListItem {
  return {
    id: id(1200 + n),
    key,
    title,
    type: WORK_TYPES[kind],
    status: WORK_STATUSES[status],
    assignee: IDEA_PEOPLE.jan,
    priority: 'medium',
    labels: [],
    size: null,
    updatedAt: '2026-11-26T09:00:00.000Z',
    parent: null,
    sprint: null,
    epicColor: color,
  };
}

/** The prototype's work: DSP-180 and DPF-41 build IDEA-3; the rest is what the picker finds. */
export const WORK = {
  dsp180: workItem(
    1,
    'DSP-180',
    'Driver app works offline in tunnels and car parks',
    'epic',
    'progress',
    'violet',
  ),
  dpf41: workItem(
    2,
    'DPF-41',
    'Handheld scanners keep scanning without network',
    'epic',
    'progress',
    'olive',
  ),
  dsp214: workItem(
    3,
    'DSP-214',
    'Driver app drops the route after a phone call',
    'bug',
    'progress',
  ),
  dsp220: workItem(4, 'DSP-220', 'Arrival window on the tracking page', 'epic', 'todo', 'plum'),
  dpf63: workItem(5, 'DPF-63', 'Gate camera reads the van’s plate', 'task', 'todo'),
};

/** A visible row of Delivered by, its link's id made from `linkN`. */
export function delivered(
  item: IssueListItem,
  children: ChildCounts | null = null,
  linkN = 0,
): DeliveryItem {
  return {
    visible: true,
    level: item.type.level === 'epic' ? 'epic' : 'standard',
    issue: item,
    project: PROJECTS[item.key.slice(0, item.key.indexOf('-')) as keyof typeof PROJECTS],
    children,
    linkId: id(1300 + linkN),
  };
}

/** IDEA-3's delivery as Olek B. reads it (both delivery projects open to him), and as a reader without Dispatch: DSP-180 its title alone, and other work he cannot open. */
export const IDEA3_DELIVERY: DeliveryItem[] = [
  delivered(WORK.dsp180, { todo: 12, inProgress: 6, done: 12 }, 1),
  delivered(WORK.dpf41, { todo: 5, inProgress: 2, done: 3 }, 2),
];
export const IDEA3_DELIVERY_HIDDEN: DeliveryItem[] = [
  { visible: false, level: 'epic', title: WORK.dsp180.title },
  delivered(WORK.dpf41, { todo: 5, inProgress: 2, done: 3 }, 2),
];

/** `GET /projects` as Olek B. reads it: the board and the two delivery projects, a Member of each unless `overrides` say otherwise. */
export function workProjects(
  overrides: Partial<Record<'DSP' | 'DPF', Partial<ProjectListItem>>> = {},
): ProjectListItem[] {
  const base = (n: number, key: string, name: string, kind: 'ideas' | 'delivery') => ({
    id: id(1400 + n),
    key,
    name,
    description: null,
    visibility: kind === 'ideas' ? ('organisation_read' as const) : ('organisation' as const),
    kind,
    archivedAt: null,
    sprints: kind === 'delivery',
    assignedToMe: 0,
    activity: Array.from({ length: ACTIVITY_DAYS }, () => 0),
    lastChangeAt: null,
    recentActors: [],
    role: 'Member' as const,
    customerService: false,
  });
  return [
    base(0, 'IDEA', 'Ideas', 'ideas'),
    { ...base(1, 'DSP', 'Dispatch', 'delivery'), ...overrides.DSP },
    { ...base(2, 'DPF', 'Depot floor', 'delivery'), ...overrides.DPF },
  ];
}

/** `GET /ideas/IDEA-n`: the row's state, with no delivery items unless given. */
export function ideaState(n: 3 | 21 | 5 | 11, overrides: Partial<IdeaState> = {}): IdeaState {
  const row = ideaNumbered(n);
  return {
    latestUpdate: row.latestUpdate,
    doneWords: row.doneWords,
    delivery: row.delivery,
    items: [],
    otherHiddenWork: false,
    ...overrides,
  };
}

export { IDEA_PEOPLE, STAGES };
