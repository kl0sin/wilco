import type {
  ForYou,
  ForYouAct,
  ForYouComing,
  ForYouItem,
  ForYouWork,
  PersonRef,
  RequestMark,
} from '@wilco/contracts';

/** For you's fixtures (For you design, the prototype's take 1): Anna K.'s Monday 30 November 2026, her last look on Thursday at 17:40, as `GET /me/for-you` answers it with delivery 1's kinds (no mentions yet). Times in the browser's zone. Invented data only. */

const id = (n: number) => `019aa0c0-0000-7000-8000-${String(n).padStart(12, '0')}`;
export const FY_ANNA: PersonRef = { id: id(1), name: 'Anna K.', image: null };
export const FY_PIOTR: PersonRef = { id: id(2), name: 'Piotr', image: null };
export const FY_TOM: PersonRef = { id: id(3), name: 'Tom R.', image: null };
export const FY_JAN: PersonRef = { id: id(4), name: 'Jan S.', image: null };
export const FY_MAJA: PersonRef = { id: id(5), name: 'Maja W.', image: null };

/** A time on the fixtures' week: day 30 is Monday, 27 Friday, 26 Thursday. */
export const fyAt = (day: number, hour: number, minute: number) =>
  new Date(2026, 10, day, hour, minute).toISOString();
/** The clock the page's specs fake: Monday, 09:40. */
export const FY_NOW = new Date(2026, 10, 30, 9, 40);

export const fyAct = (
  kind: ForYouAct['kind'],
  actor: PersonRef | null,
  at: string,
  extra: Partial<ForYouAct> = {},
): ForYouAct => ({ kind, actor, viaMcp: false, at, ...extra });

const STATUS = {
  todo: { name: 'To do', color: 'st-todo', category: 'todo' },
  reopened: { name: 'Reopened', color: 'st-reopened', category: 'todo' },
  progress: { name: 'In progress', color: 'st-progress', category: 'in_progress' },
  review: { name: 'Review', color: 'st-review', category: 'in_progress' },
  qa: { name: 'Ready for QA', color: 'st-readyqa', category: 'in_progress' },
  closed: { name: 'Closed', color: 'st-closed', category: 'done' },
  idea: { name: 'Exploring', color: 'st-progress', category: 'in_progress' },
  worked: { name: 'Being worked out', color: 'st-todo', category: 'todo' },
  fresh: { name: 'New, waiting to be looked at', color: 'st-todo', category: 'todo' },
} as const;

let quoteId = 700;
/** One row. `quote`: the newest comment's words. */
export function fyItem(
  key: string,
  title: string,
  acts: ForYouAct[],
  more: Partial<Omit<ForYouItem, 'quote'>> & {
    quote?: string;
    status?: keyof typeof STATUS;
    request?: RequestMark;
  } = {},
): ForYouItem {
  const { quote, status, request, ...rest } = more;
  const idea = key.startsWith('IDEA-');
  return {
    issue: {
      key,
      title,
      kind: idea ? 'idea' : 'issue',
      type: idea ? { name: 'Idea', icon: 'idea' } : { name: 'Task', icon: 'task' },
      status: STATUS[status ?? (idea ? 'idea' : 'progress')],
      projectKey: key.split('-')[0] ?? 'DSP',
      ...(request ? { customer: request.company, request } : {}),
    },
    at: acts.at(-1)?.at ?? fyAt(30, 9, 0),
    opened: false,
    waits: null,
    acts,
    more: false,
    quote: quote === undefined ? null : { commentId: id(quoteId++), text: quote },
    ...rest,
  };
}

/** Anna's Needs you on Monday. */
export const FY_NEEDS: ForYouItem[] = [
  fyItem(
    'DSP-266',
    'Rename the export button',
    [
      fyAct('moved', FY_ANNA, fyAt(30, 7, 30), { viaMcp: true, status: 'Review' }),
      fyAct('commented', FY_ANNA, fyAt(30, 7, 30), { viaMcp: true }),
    ],
    {
      status: 'review',
      quote:
        'Renamed to “Export for finance” on the console. The help text keeps the old name until Thursday’s release.',
    },
  ),
  fyItem(
    'IDEA-3',
    'Depot handover on a tablet, no paper',
    [fyAct('health', FY_PIOTR, fyAt(27, 17, 5), { health: 'at_risk' })],
    { quote: 'The signature pad draws off-centre on the small tablets; a fix is in review.' },
  ),
  fyItem(
    'DSP-253',
    'Signature pad draws offset on small tablets',
    [fyAct('assigned_you', FY_MAJA, fyAt(27, 16, 10))],
    { status: 'todo' },
  ),
  fyItem(
    'DSP-224',
    'Keep the map tiles for the whole route',
    [fyAct('blocker_closed', FY_JAN, fyAt(27, 15, 45), { blocker: { key: 'DSP-219' } })],
    { status: 'todo' },
  ),
  fyItem(
    'DPF-88',
    'Bay screen shows the previous van after a swap',
    [fyAct('answered', FY_TOM, fyAt(27, 14, 2))],
    {
      quote: 'The gate camera: its feed lags by one van. Piotr has a fix in progress.',
      opened: true,
    },
  ),
];

/** Anna's On what you follow on Monday. */
export const FY_FOLLOW: ForYouItem[] = [
  fyItem(
    'IDEA-11',
    'Customers see a live arrival window',
    [fyAct('commented', FY_MAJA, fyAt(30, 9, 20))],
    {
      quote:
        'Can the grocery customers start on 11 January instead of the 4th? The window needs a week of real routes first.',
    },
  ),
  fyItem(
    'DSP-258',
    'Print the handover sheet from the tablet',
    [fyAct('moved', FY_TOM, fyAt(30, 8, 30), { status: 'Ready for QA' })],
    { status: 'qa' },
  ),
  fyItem(
    'DPF-80',
    'Gate camera reads plates at night',
    [
      fyAct('moved', FY_PIOTR, fyAt(27, 17, 21), { status: 'Review' }),
      fyAct('commented', FY_PIOTR, fyAt(27, 17, 21)),
    ],
    { status: 'review', quote: 'Works under the new lamps at Riverside.' },
  ),
  fyItem(
    'DSP-214',
    'Driver app drops the route on restart',
    [
      fyAct('moved', FY_PIOTR, fyAt(27, 13, 0), { status: 'In progress' }),
      fyAct('commented', FY_TOM, fyAt(27, 13, 20)),
    ],
    { quote: 'Seen again on the depot’s older tablets this morning.' },
  ),
  fyItem(
    'DPF-84',
    'Bay numbers from the gate camera',
    [fyAct('took_off_you', FY_PIOTR, fyAt(27, 11, 40), { person: FY_TOM })],
    { opened: true },
  ),
];

/** A row of my work: no act told, opened, its time the day it reached its status. */
export const fyWork = (
  key: string,
  title: string,
  since: string,
  more: Parameters<typeof fyItem>[3] = {},
): ForYouItem =>
  fyItem(key, title, [], {
    at: since,
    opened: true,
    since,
    plan: { sprint: null, release: null },
    stands: null,
    ...more,
  });

const SPRINT_2 = { sprint: 'Sprint 2', release: '1.1' };

/** A request of Northwind whose first reply is due today at 13:00, soon since 09:00. */
export const FY_REPLY_DUE: RequestMark = {
  company: 'Northwind',
  state: 'with_team',
  clock: { kind: 'due', target: 'reply', at: fyAt(30, 13, 0), soonAt: fyAt(30, 9, 0) },
};

/** Anna's work on Monday (2026-12-21 For you home design): two In progress (one an idea), five Next (one reopened by Maja W., one a request with a reply due), one Waiting on a review, one Blocked, one Done lately. */
export const FY_WORK: ForYouWork = {
  progress: [
    fyWork('DSP-216', 'Morning summary of late deliveries for depot managers', fyAt(25, 10, 5), {
      plan: SPRINT_2,
      stands: { kind: 'no_pull_request' },
    }),
    fyWork('IDEA-7', 'One planner for two depots', fyAt(24, 16, 0), { status: 'worked' }),
  ],
  next: [
    fyWork('DSP-242', 'Route export leaves out the last stop', fyAt(27, 9, 30), {
      status: 'todo',
      request: FY_REPLY_DUE,
    }),
    fyWork('DSP-212', 'Signature photo uploads fail on slow connections', fyAt(26, 15, 0), {
      status: 'reopened',
      plan: SPRINT_2,
      stands: { kind: 'moved_back', by: FY_MAJA, at: fyAt(26, 15, 0) },
    }),
    fyWork('DPF-3', 'Handheld chargers in bay C trip the breaker', fyAt(23, 11, 0), {
      status: 'todo',
    }),
    fyWork('DPF-6', 'Shipping labels print with the address cut off', fyAt(20, 14, 0), {
      status: 'todo',
    }),
    fyWork('DSP-227', 'Timeline scrolls back to 06:00 after every save', fyAt(18, 9, 0), {
      status: 'todo',
    }),
  ],
  waiting: [
    fyWork('DSP-210', 'Webhook for route changes', fyAt(27, 16, 52), {
      status: 'review',
      plan: SPRINT_2,
      stands: { kind: 'review', number: 1163, reviewers: [{ login: 'jan-s', name: 'Jan S.' }] },
    }),
  ],
  blocked: [
    fyWork('DSP-215', 'Audit trail for manual ETA overrides', fyAt(26, 18, 5), {
      status: 'todo',
      plan: { sprint: 'Sprint 2', release: '1.2' },
      stands: {
        kind: 'blocked',
        blocker: { key: 'DSP-207', status: 'In progress', assignee: FY_JAN },
        more: false,
      },
    }),
  ],
  done: [
    fyWork('DSP-239', 'Fax confirmations for collections', fyAt(27, 11, 0), {
      status: 'closed',
    }),
  ],
};

/** No work at all. */
export const FY_NO_WORK: ForYouWork = {
  progress: [],
  next: [],
  waiting: [],
  blocked: [],
  done: [],
};

/** What is coming on Monday 30 November: Dispatch's Sprint 2 mid-way, Yard check's Sprint 1 beginning today, 1.1 due Thursday before Sprint 2 ends with four of Anna's keys, a request with a reply due soon and one late. */
export const FY_COMING: ForYouComing = {
  today: '2026-11-30',
  sprints: [
    {
      project: { key: 'DSP', name: 'Dispatch' },
      name: 'Sprint 2',
      startDate: '2026-11-23',
      endDate: '2026-12-06',
      today: '2026-11-30',
    },
    {
      project: { key: 'YRD', name: 'Yard check' },
      name: 'Sprint 1',
      startDate: '2026-11-30',
      endDate: '2026-12-11',
      today: '2026-11-30',
    },
  ],
  releases: [
    {
      project: { key: 'DSP', name: 'Dispatch' },
      name: '1.1',
      target: '2026-12-03',
      beforeSprint: 'Sprint 2',
      mine: [{ key: 'DSP-216' }, { key: 'DSP-212' }, { key: 'DSP-210' }],
      more: true,
    },
  ],
  requests: [
    {
      key: 'DSP-243',
      title: 'Proof of delivery photos arrive rotated',
      company: 'Northwind',
      clock: { kind: 'due', target: 'reply', at: fyAt(30, 8, 0), soonAt: fyAt(30, 7, 0) },
    },
    {
      key: 'DSP-242',
      title: 'Route export leaves out the last stop',
      company: 'Northwind',
      clock: FY_REPLY_DUE.clock!,
    },
  ],
};

/** Nothing coming. */
export const FY_NOTHING_COMING: ForYouComing = {
  today: '2026-11-30',
  sprints: [],
  releases: [],
  requests: [],
};

/** `GET /me/for-you` on Monday. */
export const fyMonday = (overrides: Partial<ForYou> = {}): ForYou => ({
  readAt: FY_NOW.toISOString(),
  look: fyAt(26, 17, 40),
  needs: FY_NEEDS,
  follow: FY_FOLLOW,
  work: FY_WORK,
  coming: FY_COMING,
  older: { needs: false, follow: false, work: false },
  ...overrides,
});

/** Tom R. with nothing new: the calm page. */
export const fyCalm = (): ForYou =>
  fyMonday({
    look: fyAt(30, 8, 0),
    needs: [],
    follow: [],
    work: FY_NO_WORK,
    coming: FY_NOTHING_COMING,
  });
