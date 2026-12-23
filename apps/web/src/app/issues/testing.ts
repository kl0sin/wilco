import type {
  Board,
  BoardCard,
  EpicList,
  EpicRef,
  Issue,
  IssueLink,
  IssueListItem,
  LinkAs,
  PersonRef,
  IssueType,
  ProjectDetail,
  ProjectField,
  ProjectListItem,
  SprintList,
  Status,
} from '@wilco/contracts';
import { type Provider, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CommandRegistry } from '../commands/command-registry';
import { ANNA } from '../session/testing';
import { DESCRIPTION_EDITOR } from './description-field';
import { IssueStore } from './issue.store';

/** A description editor whose chunk never arrives: the place stays the plain Markdown text area, as while it loads. Specs of the pages and the dialog use it; the editor itself has its own specs. */
export const PLAIN_DESCRIPTION = {
  provide: DESCRIPTION_EDITOR,
  useValue: () => new Promise<never>(() => undefined),
};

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
  kind: 'delivery',
  archivedAt: null,
  sprints: true,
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
    parent: null,
    epicColor: null,
    children: null,
    version: 3,
    createdVia: 'web',
    createdAt: '2026-11-10T09:00:00.000Z',
    updatedAt: '2026-11-10T09:00:00.000Z',
    resolvedAt: null,
    transitions: FLEET.transitions.filter((transition) => transition.toStatusId !== current.id),
    customValues: {},
    sprint: null,
    projectKind: 'delivery',
    delivers: null,
    ...overrides,
  };
}

export function listItem(issue: Issue): IssueListItem {
  const { id, key, title, type, status, assignee, priority, labels, size, updatedAt } = issue;
  const { parent, sprint, epicColor } = issue;
  return {
    id,
    key,
    title,
    type,
    status,
    assignee,
    priority,
    labels,
    size,
    updatedAt,
    parent,
    sprint,
    epicColor,
  };
}

/** A link of FLT-449's as `GET /issues/:key/links` draws it (links design, "API"): `as` read from FLT-449's side, the other end `key`, whose number makes both ids; open unless `done`. */
export function issueLink(
  key: string,
  as: LinkAs,
  rest: { done?: boolean; assignee?: PersonRef | null } = {},
): IssueLink {
  const n = String(Number(key.slice(key.lastIndexOf('-') + 1))).padStart(12, '0');
  return {
    id: `019aa0c0-0000-7000-8001-${n}`,
    as,
    issue: {
      id: `019aa0c0-0000-7000-8002-${n}`,
      key,
      title: `Keep the arrival window of ${key}`,
      type: type('Task'),
      status: status(rest.done ? 'Done' : 'To do'),
      assignee: rest.assignee ?? null,
    },
  };
}

/** A project as `GET /projects` lists it, for the link picker's marks and the rows' Remove (links plan decision 12): a Member of a live organisation project unless `rest` says otherwise. */
export function listedProject(
  key: string,
  name: string,
  rest: Partial<ProjectListItem> = {},
): ProjectListItem {
  return {
    id: `019aa0c0-0000-7000-8003-${[...key]
      .map((c) => c.charCodeAt(0))
      .join('')
      .padStart(12, '0')
      .slice(-12)}`,
    key,
    name,
    description: null,
    visibility: 'organisation',
    kind: 'delivery',
    archivedAt: null,
    sprints: true,
    assignedToMe: 0,
    activity: Array.from({ length: 14 }, () => 0),
    lastChangeAt: null,
    recentActors: [],
    role: 'Member',
    customerService: false,
    ...rest,
  };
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

/** For specs, and the styleguide's planning parts: Fleet's sprints on Saturday 21 Nov 2026, Sprint 14 running (16 to 26 Nov) and Sprint 15 planned after it (27 Nov to 10 Dec), as `GET /projects/FLT/sprints` answers them. */
/** Fleet's epics as a row, a card or the Parent row names them (epics design, "The web: the tag"), invented: a long name and a short one. */
export const OFFLINE: EpicRef = {
  key: 'FLT-180',
  title: 'Driver app works offline in tunnels and car parks',
  color: 'violet',
};
export const HANDOVER: EpicRef = { key: 'FLT-212', title: 'Depot handover', color: 'moss' };
/** `GET /projects/FLT/epics` with both, in their order. */
export const EPICS: EpicList = {
  items: [OFFLINE, HANDOVER].map((epic) => ({
    ...epic,
    status: status('In progress'),
    children: { todo: 2, inProgress: 1, done: 0 },
  })),
  nextCursor: null,
};

export const SPRINTS: SprintList = {
  today: '2026-11-21',
  sprints: [
    {
      number: 14,
      name: 'Sprint 14',
      goal: 'Proof-of-delivery photos reach the office from every depot, also offline.',
      startDate: '2026-11-16',
      endDate: '2026-11-26',
      state: 'active',
      version: 2,
      tally: { XS: 1, S: 3, M: 2, L: 1, XL: 0, none: 0 },
    },
    {
      number: 15,
      name: 'Sprint 15',
      goal: 'Customers get email replies to their requests, and their answers land in the thread.',
      startDate: '2026-11-27',
      endDate: '2026-12-10',
      state: 'planned',
      version: 1,
      tally: { XS: 0, S: 2, M: 3, L: 2, XL: 0, none: 1 },
    },
  ],
  lastEnded: null,
};

/** A row of the backlog or of a sprint's list: a Fleet Task in To do with the given key (its id follows the key's number), or in Done with `{ done: true }`. */
export function backlogItem(
  key: string,
  overrides: Partial<IssueListItem> & { done?: boolean } = {},
): IssueListItem {
  const { done = false, ...rest } = overrides;
  const number = Number(key.slice(key.lastIndexOf('-') + 1));
  return {
    id: `019aa0c0-0000-7000-8001-${String(number).padStart(12, '0')}`,
    key,
    title: `Issue ${key}`,
    type: type('Task'),
    status: status(done ? 'Done' : 'To do'),
    assignee: null,
    priority: 'medium',
    labels: [],
    size: null,
    updatedAt: '2026-11-20T09:00:00.000Z',
    parent: null,
    sprint: null,
    epicColor: null,
    ...rest,
  };
}

/** For specs and the styleguide's board parts: the people of the board mockups (board-c), invented. */
export const PEOPLE: Readonly<Record<'anna' | 'piotr' | 'jan' | 'tom', PersonRef>> = {
  anna: { id: ANNA.user.id, name: 'Anna K.', image: null },
  piotr: { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null },
  jan: { id: '019aa0c0-0000-7000-8000-000000000003', name: 'Jan S.', image: null },
  tom: { id: '019aa0c0-0000-7000-8000-000000000004', name: 'Tom R.', image: null },
};

/** A card of the board: a Fleet Task in To do with the given key (its id follows the key's number), no signals. */
export function boardCard(key: string, overrides: Partial<BoardCard> = {}): BoardCard {
  return {
    ...backlogItem(key),
    resolution: null,
    lastChange: null,
    ticks: [],
    changed: false,
    stuck: null,
    blockedBy: [],
    ...overrides,
  };
}

/** Fleet's board on Monday 23 Nov 2026 (board-c frame 01): Sprint 14 running (16 to 26 Nov, working day 6 of 9, four working days left), Anna's last visit four hours earlier, eight open cards across the columns and three done ones (Closed with its resolution), as `GET /projects/FLT/board` answers them. */
export const BOARD: Board = {
  scope: 'sprint',
  sprint: {
    number: 14,
    name: 'Sprint 14',
    goal: 'Crew app works offline on the depot Wi-Fi, and queued photos reach the office within five minutes of the signal returning',
    startDate: '2026-11-16',
    endDate: '2026-11-26',
  },
  nextSprint: null,
  runsSprints: true,
  today: '2026-11-23',
  lastVisit: '2026-11-23T05:00:00.000Z',
  changedOutside: false,
  readAt: '2026-11-23T09:00:00.000Z',
  cards: [
    boardCard('FLT-527', {
      title: 'Route sheet opens without a signal',
      size: 'M',
      lastChange: {
        kind: 'created',
        field: null,
        newDisplay: null,
        actor: PEOPLE.piotr,
        via: 'web',
        clientName: null,
        at: '2026-11-16T09:00:00.000Z',
      },
      ticks: ['2026-11-16', '2026-11-19'],
    }),
    boardCard('FLT-501', {
      title: 'Offline queue for proof-of-delivery photos',
      size: 'L',
      priority: 'high',
      assignee: PEOPLE.anna,
      lastChange: {
        kind: 'field_changed',
        field: 'assignee',
        newDisplay: null,
        actor: PEOPLE.piotr,
        via: 'web',
        clientName: null,
        at: '2026-11-20T09:00:00.000Z',
      },
      ticks: ['2026-11-16', '2026-11-18', '2026-11-20'],
    }),
    boardCard('FLT-508', {
      title: 'Compress photos before they are queued',
      size: 'M',
      assignee: PEOPLE.tom,
      lastChange: {
        kind: 'field_changed',
        field: 'size',
        newDisplay: 'M',
        actor: PEOPLE.tom,
        via: 'web',
        clientName: null,
        at: '2026-11-23T08:20:00.000Z',
      },
      ticks: ['2026-11-17', '2026-11-23'],
      changed: true,
    }),
    boardCard('FLT-449', {
      title: 'Sign-in loop with single sign-on on the depot tablets',
      type: type('Bug'),
      status: status('Reopened'),
      size: 'M',
      priority: 'highest',
      assignee: PEOPLE.piotr,
      lastChange: {
        kind: 'transitioned',
        field: 'status',
        newDisplay: 'Reopened',
        actor: PEOPLE.tom,
        via: 'web',
        clientName: null,
        at: '2026-11-23T06:00:00.000Z',
      },
      ticks: ['2026-11-16', '2026-11-17', '2026-11-23'],
      changed: true,
    }),
    boardCard('FLT-450', {
      title: 'Badge count stays stale after sync',
      type: type('Bug'),
      status: status('Reopened'),
      size: 'S',
      assignee: PEOPLE.jan,
      lastChange: {
        kind: 'field_changed',
        field: 'title',
        newDisplay: 'Badge count stays stale after sync',
        actor: PEOPLE.jan,
        via: 'web',
        clientName: null,
        at: '2026-11-19T09:00:00.000Z',
      },
      ticks: ['2026-11-19'],
    }),
    boardCard('FLT-504', {
      title: 'Retry uploads when the signal comes back',
      status: status('In progress'),
      size: 'M',
      assignee: PEOPLE.tom,
      lastChange: {
        kind: 'transitioned',
        field: 'status',
        newDisplay: 'In progress',
        actor: PEOPLE.tom,
        via: 'web',
        clientName: null,
        at: '2026-11-19T09:00:00.000Z',
      },
      ticks: ['2026-11-16', '2026-11-18', '2026-11-19'],
      stuck: { days: 4, usualDays: 1 },
    }),
    boardCard('FLT-509', {
      title: 'Queue survives an app restart',
      status: status('In progress'),
      size: 'M',
      priority: 'high',
      lastChange: {
        kind: 'field_changed',
        field: 'priority',
        newDisplay: 'High',
        actor: PEOPLE.piotr,
        via: 'web',
        clientName: null,
        at: '2026-11-23T07:00:00.000Z',
      },
      ticks: ['2026-11-18', '2026-11-23'],
      changed: true,
    }),
    boardCard('FLT-502', {
      title: 'Upload status on the job sheet',
      status: status('Code review'),
      size: 'S',
      assignee: PEOPLE.jan,
      lastChange: {
        kind: 'transitioned',
        field: 'status',
        newDisplay: 'Code review',
        actor: PEOPLE.jan,
        via: 'web',
        clientName: null,
        at: '2026-11-23T08:00:00.000Z',
      },
      ticks: ['2026-11-20', '2026-11-23'],
      changed: true,
    }),
  ],
  nextCursor: null,
  done: [
    boardCard('FLT-503', {
      title: "Store photos in the app's private folder",
      status: status('Done'),
      assignee: PEOPLE.anna,
      lastChange: {
        kind: 'transitioned',
        field: 'status',
        newDisplay: 'Done',
        actor: PEOPLE.anna,
        via: 'web',
        clientName: null,
        at: '2026-11-20T09:00:00.000Z',
      },
    }),
    boardCard('FLT-516', {
      title: 'Driver app crashes on a missing route',
      status: status('Closed'),
      resolution: 'Duplicate',
      assignee: PEOPLE.piotr,
    }),
    boardCard('FLT-517', {
      title: 'Old export button in the settings',
      status: status('Closed'),
      resolution: "Won't do",
      assignee: PEOPLE.tom,
    }),
  ],
  doneMore: false,
};

/** Polls until `ready` holds (10 s at most, a ceiling for a busy machine), for what arrives after a lazy chunk and a timer. */
async function until(ready: () => boolean, what: string): Promise<void> {
  const end = Date.now() + 10_000;
  while (!ready() && Date.now() < end) await new Promise((done) => setTimeout(done, 10));
  if (!ready()) throw new Error(`Timed out waiting for ${what}`);
}

const openDialog = () => document.querySelector<HTMLElement>('app-new-issue-dialog');

/** The New issue the page on screen offers the command menu, or undefined. */
export const offeredNewIssue = () =>
  TestBed.inject(CommandRegistry)
    .page()?.()
    .verbs.find((verb) => verb.id === 'new-issue');

/** What the menu's New issue row carries on a page with the button: its words and the C cap. */
export const NEW_ISSUE_VERB = {
  label: 'New issue',
  keys: 'C',
  synonyms: ['create', 'add', 'bug', 'task', 'story'],
};

/** The New issue dialog a page's button opened (its chunk loaded and its first answers in); opens it when none is open. */
export async function newIssueDialog(fixture: {
  nativeElement: unknown;
  whenStable(): Promise<unknown>;
}): Promise<HTMLElement> {
  if (!openDialog()) {
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('app-new-issue-button button')
      ?.click();
    await until(() => openDialog() !== null, 'the New issue dialog');
    await fixture.whenStable();
  }
  return openDialog() as HTMLElement;
}

/** Types `title` into the open dialog's Title and presses Enter there, which creates. */
export function createInDialog(dialog: HTMLElement, title: string): void {
  const field = dialog.querySelector<HTMLTextAreaElement>('textarea.title') as HTMLTextAreaElement;
  field.value = title;
  field.dispatchEvent(new Event('input'));
  field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
}

/** Waits until no New issue dialog is open (it closes after its short fall). */
export function dialogClosed(): Promise<void> {
  return until(() => openDialog() === null, 'the dialog to close');
}

/** For specs and the styleguide's mention sample: an issue's people as its store holds them, for the read view's names (`MarkdownView`) where no real store is. */
export function issuePeople(people: readonly PersonRef[]): Provider {
  return { provide: IssueStore, useValue: { people: signal(people) } };
}
