import type { ForYou, ForYouAct, ForYouItem, PersonRef } from '@wilco/contracts';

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
  progress: { name: 'In progress', color: 'st-progress', category: 'in_progress' },
  review: { name: 'Review', color: 'st-review', category: 'in_progress' },
  qa: { name: 'Ready for QA', color: 'st-readyqa', category: 'in_progress' },
  idea: { name: 'Exploring', color: 'st-progress', category: 'in_progress' },
} as const;

let quoteId = 700;
/** One row. `quote`: the newest comment's words. */
export function fyItem(
  key: string,
  title: string,
  acts: ForYouAct[],
  more: Partial<Omit<ForYouItem, 'quote'>> & { quote?: string; status?: keyof typeof STATUS } = {},
): ForYouItem {
  const { quote, status = 'progress', ...rest } = more;
  const idea = key.startsWith('IDEA-');
  return {
    issue: {
      key,
      title,
      kind: idea ? 'idea' : 'issue',
      type: idea ? { name: 'Idea', icon: 'idea' } : { name: 'Task', icon: 'task' },
      status: idea ? STATUS.idea : STATUS[status],
      projectKey: key.split('-')[0] ?? 'DSP',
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

/** `GET /me/for-you` on Monday. */
export const fyMonday = (overrides: Partial<ForYou> = {}): ForYou => ({
  readAt: FY_NOW.toISOString(),
  look: fyAt(26, 17, 40),
  needs: FY_NEEDS,
  follow: FY_FOLLOW,
  older: { needs: false, follow: false },
  ...overrides,
});

/** Tom R. with nothing new: the calm page. */
export const fyCalm = (): ForYou => fyMonday({ look: fyAt(30, 8, 0), needs: [], follow: [] });
