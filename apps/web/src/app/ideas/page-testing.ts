import type {
  BoardField,
  CustomValue,
  IdeaState,
  IdeasBoard,
  Issue,
  ProjectDetail,
  ProjectField,
} from '@wilco/contracts';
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

/** `GET /ideas/IDEA-n`: the row's state; delivery items are delivery 4's other half, so none here. */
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
