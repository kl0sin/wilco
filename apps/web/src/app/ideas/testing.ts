import type {
  BoardField,
  BoardView,
  FieldOption,
  FieldRole,
  IdeaHealth,
  IdeaRow,
  IdeaShare,
  IdeasBoard,
  PersonRef,
  Status,
} from '@wilco/contracts';

/** For specs, the styleguide and the browser checks: the Ideas board of the approved prototype (`.superpowers/prototypes/ideas`, its twenty-one ideas), as `GET /ideas` answers it on Friday 27 November 2026. Invented data only. Type imports only, so a script can load this file as it is. */

const id = (n: number) => `019aa0c0-0000-7000-8000-${String(n).padStart(12, '0')}`;

export const IDEA_PEOPLE = {
  anna: { id: id(1), name: 'Anna K.', image: null },
  piotr: { id: id(2), name: 'Piotr', image: null },
  jan: { id: id(3), name: 'Jan S.', image: null },
  tom: { id: id(4), name: 'Tom R.', image: null },
  maja: { id: id(5), name: 'Maja W.', image: null },
  olek: { id: id(6), name: 'Olek B.', image: null },
  ewa: { id: id(7), name: 'Ewa N.', image: null },
} satisfies Record<string, PersonRef>;
type Who = keyof typeof IDEA_PEOPLE;

const status = (n: number, name: string, category: Status['category'], color: string): Status => ({
  id: id(900 + n),
  name,
  category,
  color,
  resolutions: [],
});
export const STAGES = {
  triage: status(1, 'New, waiting to be looked at', 'todo', 'st-todo'),
  discovery: status(2, 'Being worked out', 'todo', 'st-review'),
  delivery: status(3, 'Being built', 'in_progress', 'st-progress'),
  done: status(4, 'Shipped', 'done', 'st-done'),
  closed: status(5, 'Not doing', 'done', 'st-closed'),
};
type Stage = keyof typeof STAGES;

const option = (n: number, label: string): FieldOption => ({
  id: id(800 + n),
  label,
  color: 'st-todo',
  retired: false,
});
const field = (
  n: number,
  name: string,
  type: BoardField['type'],
  role: FieldRole,
  options: FieldOption[] = [],
  extra: Partial<BoardField> = {},
): BoardField => ({
  id: id(700 + n),
  name,
  type,
  options,
  version: 1,
  retiredAt: null,
  look: null,
  role,
  optionRoles: {},
  shared: false,
  sharedWith: [],
  ...extra,
});
const LEVELS = ['very low', 'low', 'medium', 'high', 'very high'];
const HORIZON_OPTIONS = [option(1, 'Now'), option(2, 'Next'), option(3, 'Later')];
export const IDEA_FIELDS = {
  horizon: field(1, 'Horizon', 'select', 'horizon', HORIZON_OPTIONS, {
    optionRoles: { [id(801)]: 'now', [id(802)]: 'next', [id(803)]: 'later' },
  }),
  impact: field(
    2,
    'Impact',
    'select',
    'impact',
    LEVELS.map((label, at) => option(10 + at, label)),
    { look: 'scale' },
  ),
  effort: field(
    3,
    'Effort',
    'select',
    'effort',
    LEVELS.map((label, at) => option(20 + at, label)),
    { look: 'scale' },
  ),
  category: field(
    4,
    'Category',
    'select',
    'category',
    ['Quick win', 'New feature', 'Large bet', 'Unblocks the team'].map((label, at) =>
      option(30 + at, label),
    ),
  ),
  confidence: field(
    5,
    'Confidence',
    'select',
    'confidence',
    ['Low', 'Medium', 'High'].map((label, at) => option(40 + at, label)),
  ),
  area: field(
    6,
    'Area',
    'select',
    'area',
    ['Driver app', 'Customer portal', 'Planning', 'Billing', 'Depot'].map((label, at) =>
      option(50 + at, label),
    ),
  ),
  segments: field(
    7,
    'Customer segments',
    'multi_select',
    'segments',
    ['Parcel carriers', 'Grocery', 'Retail', 'Pharma'].map((label, at) => option(60 + at, label)),
  ),
  customers: field(8, 'Customers', 'multi_select', 'customers'),
  goal: field(9, 'Goal', 'text', 'goal'),
  start: field(10, 'Start', 'date', 'start'),
  target: field(11, 'Target', 'date', 'target'),
};
const F = IDEA_FIELDS;
const pick = (from: BoardField, label: string) => from.options.find((o) => o.label === label)!.id;

/** The board's default view (the template's): Health, Latest update, Delivery, Impact, Effort, Horizon, Owner; grouped by Horizon; our order. */
export const DEFAULT_VIEW: BoardView = {
  columns: [
    'health',
    'update',
    'delivery',
    `field:${F.impact.id}`,
    `field:${F.effort.id}`,
    `field:${F.horizon.id}`,
    'owner',
  ],
  group: `field:${F.horizon.id}`,
  sort: 'rank',
};
/** What a row draws under the default view: its columns less the grouping. */
export const ROW_COLUMNS = DEFAULT_VIEW.columns.filter((column) => column !== DEFAULT_VIEW.group);

/** A day of November 2026 (or another month) at 09:30 UTC: the same calendar day in every zone from UTC−9 to UTC+14. */
const at = (day: string) => `2026-${day}T09:30:00.000Z`;

export const NO_SHARE: IdeaShare = {
  attached: false,
  empty: false,
  done: 0,
  inProgress: 0,
  doneWeekAgo: 0,
};
const share = (done: number, inProgress: number, doneWeekAgo: number): IdeaShare => ({
  attached: true,
  empty: false,
  done,
  inProgress,
  doneWeekAgo,
});
const EMPTY_SHARE: IdeaShare = { ...NO_SHARE, attached: true, empty: true };

interface Seed {
  stage: Stage;
  horizon?: 'Now' | 'Next' | 'Later';
  owner: Who | null;
  raised: Who;
  impact?: number;
  effort?: number;
  area?: string;
  update?: [day: string, by: Who, health: IdeaHealth, body: string];
  done?: [day: string, by: Who, note: string];
  delivery?: IdeaShare;
  created: string;
}

/** One idea of the board, its id following its number. */
export function idea(n: number, title: string, pitch: string, seed: Seed): IdeaRow {
  const values: IdeaRow['customValues'] = {};
  if (seed.horizon) values[F.horizon.id] = pick(F.horizon, seed.horizon);
  if (seed.impact) values[F.impact.id] = F.impact.options[seed.impact - 1]!.id;
  if (seed.effort) values[F.effort.id] = F.effort.options[seed.effort - 1]!.id;
  if (seed.area) values[F.area.id] = pick(F.area, seed.area);
  const update = seed.update;
  return {
    key: `IDEA-${n}`,
    title,
    pitch,
    status: STAGES[seed.stage],
    owner: seed.owner === null ? null : IDEA_PEOPLE[seed.owner],
    raisedBy: IDEA_PEOPLE[seed.raised],
    customValues: values,
    latestUpdate: update
      ? {
          id: id(5000 + n),
          health: update[2],
          body: update[3],
          author: IDEA_PEOPLE[update[1]],
          occurredAt: at(update[0]),
          editedAt: null,
        }
      : null,
    doneWords: seed.done
      ? { note: seed.done[2], by: IDEA_PEOPLE[seed.done[1]], at: at(seed.done[0]) }
      : null,
    delivery: seed.delivery ?? NO_SHARE,
    lastCommentAt: null,
    updatedAt: at(seed.created),
    createdAt: at(seed.created),
    version: 1,
  };
}

/** The prototype's twenty-one ideas in our order, their shares counted from its delivery epics and issues (IDEA-3: DSP-180 and DPF-41, 15 of 40 done, 11 a week ago). */
export const IDEAS: IdeaRow[] = [
  idea(
    3,
    'Drivers can work a whole shift without signal',
    'The driver app keeps the day’s stops, photos and signatures, and sends them the moment signal is back.',
    {
      stage: 'delivery',
      horizon: 'Now',
      owner: 'jan',
      raised: 'olek',
      impact: 5,
      effort: 4,
      area: 'Driver app',
      update: [
        '11-24',
        'jan',
        'on_track',
        'Tunnel test passed at the Northgate depot; car parks are next week.',
      ],
      delivery: share(37, 20, 27),
      created: '10-20',
    },
  ),
  idea(
    7,
    'Depot handover on a tablet, no paper',
    'Depots sign the day’s parcels over to drivers on a tablet, and the record is there when a customer asks.',
    {
      stage: 'delivery',
      horizon: 'Now',
      owner: 'piotr',
      raised: 'anna',
      impact: 4,
      effort: 3,
      area: 'Depot',
      update: [
        '11-23',
        'piotr',
        'at_risk',
        'The signature pad draws off-centre on the small tablets; a fix is in review.',
      ],
      delivery: share(50, 21, 42),
      created: '10-06',
    },
  ),
  idea(
    9,
    'Invoices leave the console without an export by hand',
    'Finance stops copying the monthly export into the invoicing system; invoices go out in each customer’s time zone.',
    {
      stage: 'delivery',
      horizon: 'Now',
      owner: 'tom',
      raised: 'maja',
      impact: 4,
      effort: 4,
      area: 'Billing',
      update: [
        '11-26',
        'maja',
        'off_track',
        'Finance needs the customer’s time zone on every stop first; we are two weeks behind the date we gave.',
      ],
      delivery: share(16, 16, 16),
      created: '10-27',
    },
  ),
  idea(
    14,
    'Driver app speaks Polish and Ukrainian',
    'Many of our drivers read Polish or Ukrainian first; the app follows the language of the phone.',
    {
      stage: 'delivery',
      horizon: 'Now',
      owner: 'maja',
      raised: 'olek',
      impact: 3,
      effort: 1,
      area: 'Driver app',
      update: [
        '11-25',
        'maja',
        'on_track',
        'Polish is with the drivers at two depots; the Ukrainian texts come back from the translator on Monday.',
      ],
      delivery: share(66, 33, 33),
      created: '11-02',
    },
  ),
  idea(
    12,
    'One stop sheet a driver reads in two seconds',
    'One screen per stop: the name, the door, the parcels and what the customer asked for, in type that reads at arm’s length.',
    {
      stage: 'delivery',
      horizon: 'Now',
      owner: 'anna',
      raised: 'jan',
      impact: 3,
      effort: 2,
      area: 'Driver app',
      update: [
        '11-20',
        'anna',
        'on_track',
        'Designs agreed with three drivers; building starts when the offline work lands.',
      ],
      delivery: EMPTY_SHARE,
      created: '11-03',
    },
  ),
  idea(
    15,
    'Customers see a live arrival window',
    'The customer gets a 30-minute window that tightens as the van comes closer, instead of “between 8 and 6”.',
    {
      stage: 'discovery',
      horizon: 'Now',
      owner: 'olek',
      raised: 'olek',
      impact: 5,
      effort: 5,
      area: 'Customer portal',
      update: [
        '11-19',
        'olek',
        'on_track',
        'Two grocery customers will try a 30-minute window with us in January.',
      ],
      created: '11-04',
    },
  ),
  idea(
    18,
    'One planner for two depots',
    'A planner who runs Northgate and Riverside plans both from one screen and moves a van between them.',
    {
      stage: 'discovery',
      horizon: 'Next',
      owner: 'maja',
      raised: 'anna',
      impact: 4,
      effort: 4,
      area: 'Planning',
      update: [
        '11-18',
        'maja',
        'at_risk',
        'The depots disagree on who owns a shared van; we need that rule before we build.',
      ],
      created: '10-29',
    },
  ),
  idea(
    24,
    'Depot floor shows which bay a van is in',
    'Loaders see on the floor screen which bay each van stands in, so nobody walks the yard to look.',
    {
      stage: 'delivery',
      horizon: 'Next',
      owner: 'piotr',
      raised: 'piotr',
      impact: 2,
      effort: 2,
      area: 'Depot',
      update: [
        '11-24',
        'piotr',
        'on_track',
        'The first floor screen is up at Riverside; bay numbers come from the gate camera next.',
      ],
      delivery: share(0, 100, 0),
      created: '11-10',
    },
  ),
  idea(
    22,
    'Pharma deliveries keep a temperature record',
    'Each cool box reports its temperature along the route, and the record goes with the delivery note.',
    {
      stage: 'discovery',
      horizon: 'Next',
      owner: 'tom',
      raised: 'olek',
      impact: 4,
      effort: 5,
      area: 'Driver app',
      update: [
        '11-16',
        'tom',
        'on_track',
        'The sample sensor boxes arrive on 7 December; we test them on one pharma round.',
      ],
      created: '11-05',
    },
  ),
  idea(
    21,
    'Returns booked by the driver at the door',
    'The driver takes a return at the door and the label prints at the depot before the van is back.',
    {
      stage: 'triage',
      horizon: 'Next',
      owner: 'piotr',
      raised: 'olek',
      impact: 3,
      effort: 3,
      area: 'Driver app',
      created: '11-13',
    },
  ),
  idea(
    26,
    'Second delivery day booked by the customer',
    'When nobody is home, the customer picks the next day from the card’s link instead of calling us.',
    {
      stage: 'triage',
      horizon: 'Next',
      owner: 'olek',
      raised: 'olek',
      impact: 4,
      effort: 3,
      area: 'Customer portal',
      created: '11-12',
    },
  ),
  idea(
    30,
    'Customs papers travel with cross-border loads',
    'The customs documents are attached to the load in the console and reach the border with the driver.',
    {
      stage: 'discovery',
      horizon: 'Later',
      owner: 'tom',
      raised: 'maja',
      impact: 3,
      effort: 4,
      area: 'Planning',
      update: [
        '11-09',
        'tom',
        'at_risk',
        'Waiting on the customs broker’s new file format; nothing to build before March.',
      ],
      created: '10-14',
    },
  ),
  idea(
    33,
    'Carbon report per customer, every month',
    'Each customer gets the emissions of their deliveries for the month, worked out from the routes we drove.',
    {
      stage: 'discovery',
      horizon: 'Later',
      owner: 'olek',
      raised: 'olek',
      impact: 3,
      effort: 3,
      area: 'Billing',
      update: [
        '11-12',
        'olek',
        'on_track',
        'Two customers asked for it in tenders; we are waiting on the fuel data.',
      ],
      created: '10-22',
    },
  ),
  idea(
    31,
    'Fuel cards matched against routes',
    'Finance sees which fuel was bought off the route without checking the receipts by hand.',
    {
      stage: 'triage',
      horizon: 'Later',
      owner: 'tom',
      raised: 'tom',
      impact: 3,
      effort: 2,
      area: 'Billing',
      created: '11-04',
    },
  ),
  idea(
    28,
    'Drivers swap shifts in the app',
    'A driver offers a shift, a colleague takes it, and the planner approves with one tap.',
    {
      stage: 'triage',
      horizon: 'Later',
      owner: 'maja',
      raised: 'piotr',
      impact: 2,
      effort: 3,
      area: 'Driver app',
      created: '10-29',
    },
  ),
  idea(
    35,
    'Dispatchers see a van’s load before it leaves',
    'Dispatch sees how full each van is before it leaves the depot, and moves a stop when one is overloaded.',
    {
      stage: 'triage',
      horizon: 'Later',
      owner: 'piotr',
      raised: 'tom',
      impact: 3,
      effort: 3,
      area: 'Planning',
      created: '10-27',
    },
  ),
  idea(
    36,
    'A dark screen for the night shift at the depot',
    'The floor screens and the scanners switch to a dark screen after eight so loaders are not dazzled.',
    {
      stage: 'triage',
      owner: 'anna',
      raised: 'piotr',
      impact: 1,
      effort: 1,
      area: 'Depot',
      created: '11-21',
    },
  ),
  idea(
    38,
    'Weekly delivery summary for each customer',
    'Every Monday each customer gets last week’s deliveries, failures and reasons in one email.',
    { stage: 'triage', owner: null, raised: 'olek', created: '11-26' },
  ),
  idea(
    5,
    'Routes come in from the planner without a spreadsheet',
    'The next day’s routes arrive from the planning system on their own; nobody pastes a spreadsheet at six in the morning.',
    {
      stage: 'done',
      horizon: 'Now',
      owner: 'tom',
      raised: 'anna',
      impact: 4,
      effort: 3,
      area: 'Planning',
      update: [
        '11-12',
        'tom',
        'on_track',
        'Live at every depot since 12 November; the spreadsheet is retired.',
      ],
      done: ['11-12', 'tom', 'Live at every depot since 12 November; the spreadsheet is retired.'],
      delivery: share(100, 0, 100),
      created: '09-21',
    },
  ),
  idea(
    8,
    'Photos of damaged parcels reach the customer by themselves',
    'When a driver photographs a damaged parcel, the customer gets the photo with the delivery note.',
    {
      stage: 'done',
      horizon: 'Now',
      owner: 'maja',
      raised: 'olek',
      impact: 3,
      effort: 2,
      area: 'Customer portal',
      update: [
        '10-30',
        'maja',
        'on_track',
        'Delivered on 30 October; claims are answered a day sooner.',
      ],
      done: ['10-30', 'maja', 'Delivered on 30 October; claims are answered a day sooner.'],
      delivery: share(100, 0, 100),
      created: '09-28',
    },
  ),
  idea(
    11,
    'Delivery notes printed at the depot',
    'Each depot prints the delivery notes for the day so drivers carry paper copies.',
    {
      stage: 'closed',
      owner: 'anna',
      raised: 'piotr',
      area: 'Depot',
      done: [
        '11-10',
        'anna',
        'Every customer we asked takes the digital note; printers at five depots would cost more than they save.',
      ],
      created: '10-19',
    },
  ),
];

/** `GET /ideas` for a person on the board: the template's statuses and fields, the board's view, the prototype's ideas. */
export function ideasBoard(overrides: Partial<IdeasBoard> = {}): IdeasBoard {
  return {
    project: { key: 'IDEA', name: 'Ideas', archived: false },
    you: { onBoard: true, admin: false },
    statuses: Object.values(STAGES),
    fields: Object.values(IDEA_FIELDS),
    view: { ...DEFAULT_VIEW, mine: false },
    boardView: DEFAULT_VIEW,
    items: IDEAS,
    truncated: false,
    people: [],
    ...overrides,
  };
}

/** One idea of `IDEAS` by its number. */
export const ideaNumbered = (n: number): IdeaRow => IDEAS.find((each) => each.key === `IDEA-${n}`)!;
