import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { Queue, QueueRow } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { NOW } from '../ui/format/now';
import { VIEWER_ZONE } from '../ui/format/request-time';
import { RequestsPage } from './requests-page';

const NOW_AT = new Date('2026-12-17T10:00:00.000Z');
const id = (n: number) => `019aa0c0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const NORTHWIND = { id: id(81), name: 'Northwind Logistics', mark: 'Northwind' };
const row = (key: string, title: string, more: Partial<QueueRow> = {}): QueueRow => ({
  key,
  title,
  company: NORTHWIND,
  requester: { id: id(1), name: 'Lena P.', image: null },
  assignee: null,
  clock: { kind: 'waiting', since: '2026-12-16T15:00:00.000Z' },
  lastActivityAt: '2026-12-16T15:00:00.000Z',
  waitingSince: '2026-12-16T15:00:00.000Z',
  waitingBy: 'Lena P.',
  replied: false,
  done: false,
  note: null,
  goesOut: null,
  ...more,
});
const QUEUE: Queue = {
  fixed: [],
  waiting: [
    row('FLT-234', 'Holiday routes do not open', {
      clock: {
        kind: 'due',
        target: 'reply',
        at: '2026-12-17T08:00:00.000Z',
        soonAt: '2026-12-17T07:00:00.000Z',
      },
    }),
    row('FLT-228', 'Can a driver swap vans?', {
      assignee: { id: id(2), name: 'Jan S.', image: null },
    }),
  ],
  replied: [row('FLT-219', 'Drivers see yesterday’s stops', { clock: null })],
  pace: { firstReplyMinutes: 180, solveMinutes: 960, onTimeInTen: 9, dayMinutes: 480 },
  companies: [NORTHWIND, { id: id(82), name: 'Oakline Freight' }],
};
const ok = (body: unknown): Reply => ({ status: 200, body });

async function render(url: string, replies: Record<string, Reply>) {
  const server = fakeServer(replies);
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'projects/:key/requests', component: RequestsPage },
        { path: 'issues/:key', children: [] },
      ]),
      { provide: NOW, useValue: () => NOW_AT },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await harness.fixture.whenStable();
  const el = harness.fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
  return { harness, el, text, server };
}

describe('RequestsPage (Customer Service plan, Task 9)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists what waits for the team in the API’s order and what the team replied, with the pace and no count', async () => {
    const { el, text } = await render('/projects/FLT/requests', {
      'GET /projects/FLT/requests': ok(QUEUE),
    });
    expect(text(el.querySelector('h1'))).toBe('Customer requests');
    expect(el.textContent).toContain(
      'Last 30 days: first reply in 3 h · solved in 2 days · 9 in 10 on time',
    );
    const rows = (section: string) =>
      [...el.querySelectorAll(`section[aria-labelledby="${section}"] tbody tr`)].map((tr) =>
        [...tr.querySelectorAll('td')].map((td) => {
          // A face's drawn initial and a time's short form are not the cell's words.
          const words = td.cloneNode(true) as HTMLElement;
          // The narrow sheet's labels ("Raised by", "Has it") are its headers' words.
          words.querySelectorAll('svg, .short, .label').forEach((node) => node.remove());
          return text(words);
        }),
      );
    expect(rows('requests-waiting')).toEqual([
      [
        'FLT-234',
        'Holiday routes do not open',
        'Northwind',
        'Lena P.',
        'Nobody has it',
        'Reply 2 h late',
      ],
      ['FLT-228', 'Can a driver swap vans?', 'Northwind', 'Lena P.', 'Jan S.', 'Waiting 19 h'],
    ]);
    expect(rows('requests-replied')[0]?.slice(0, 2)).toEqual([
      'FLT-219',
      'Drivers see yesterday’s stops',
    ]);
    expect(rows('requests-replied')[0]?.[5]).toMatch(/^Replied \w{3} 16 Dec$/);
    expect(el.querySelector('a.row-link')?.getAttribute('href')).toBe('/issues/FLT-234');
    // Below 760 px the heads are gone: each name says what it is (team review minor 10).
    expect(
      [
        ...el
          .querySelectorAll('section[aria-labelledby="requests-waiting"] tbody tr')[1]!
          .querySelectorAll('.label'),
      ].map((label) => text(label)),
    ).toEqual(['Raised by', 'Has it']);
    expect(el.textContent).not.toMatch(/\b[23] (requests|waiting)\b/);
  });

  it('says when nobody hears about requests, until the viewer switches on Notify me (team review I1)', async () => {
    const service = {
      enabled: true,
      publicName: null,
      info: '',
      supportHours: '',
      contact: '',
      link: null,
      targets: { firstReplyMinutes: null, solveMinutes: null, workingHours: null, timeZone: null },
      kinds: [],
      companies: [],
      others: [],
      watchers: [] as { id: string; name: string; image: null }[],
      watching: false,
      mailReady: true,
      dayMinutes: 1440,
      pace: null,
      version: 1,
    };
    const me = { id: id(1), name: 'Anna K.', image: null };
    const { el, text, harness } = await render('/projects/FLT/requests', {
      'GET /projects/FLT/requests': ok(QUEUE),
      'GET /projects/FLT/service': ok(service),
    });
    expect(text(el.querySelector('.nobody'))).toBe(
      'Nobody hears about new or late requests. Switch on Notify me about requests.',
    );
    harness.fixture.destroy();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const heard = await render('/projects/FLT/requests', {
      'GET /projects/FLT/requests': ok(QUEUE),
      'GET /projects/FLT/service': ok({ ...service, watchers: [me], watching: true }),
    });
    expect(heard.el.querySelector('app-notify-requests')?.textContent).toContain('Notify me');
    expect(heard.el.querySelector('.nobody')).toBeNull();
  });

  it('filters by company from the address and says when nothing from it waits', async () => {
    const { el, text, harness } = await render(`/projects/FLT/requests?company=${id(82)}`, {
      [`GET /projects/FLT/requests?company=${id(82)}`]: ok({ ...QUEUE, waiting: [], replied: [] }),
    });
    expect(text(el.querySelector('section[aria-labelledby="requests-waiting"] .none'))).toBe(
      'Nothing from Oakline Freight waits for the team.',
    );
    expect(text(el.querySelector('app-filter-pill'))).toContain('Oakline Freight');
    expect(TestBed.inject(Router).url).toContain(`company=${id(82)}`);
    harness.fixture.destroy();
  });

  it('shows Waiting beside the due time once the first reply is in, with whose message in its name', async () => {
    const solve = {
      kind: 'due' as const,
      target: 'solve' as const,
      at: '2026-12-18T13:00:00.000Z',
      soonAt: '2026-12-18T07:00:00.000Z',
    };
    const since = '2026-12-17T09:00:00.000Z';
    const { el, text } = await render('/projects/FLT/requests', {
      'GET /projects/FLT/requests': ok({
        ...QUEUE,
        waiting: [
          row('FLT-240', 'Route export leaves out the last stop', {
            clock: solve,
            replied: true,
            waitingSince: since,
          }),
          row('FLT-241', 'Wrong depot on van WX 4420', { clock: solve, replied: false }),
          // Without targets the clock already says how long it waits: no second Waiting.
          row('FLT-242', 'Can a driver swap vans?', {
            clock: { kind: 'waiting', since },
            replied: true,
            waitingSince: since,
          }),
          row('FLT-243', 'Gate 3 scanner offline', {
            clock: solve,
            replied: true,
            waitingSince: since,
            waitingBy: null,
          }),
        ],
      }),
    });
    const at = new Intl.DateTimeFormat('en-US', {
      timeZone: VIEWER_ZONE,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(since));
    const rows = [...el.querySelectorAll('section[aria-labelledby="requests-waiting"] tbody tr')];
    const chips = (tr: Element) =>
      [...tr.querySelectorAll('td.due app-request-time')].map((chip) => ({
        text: text(chip.querySelector('.full')),
        name: chip.getAttribute('aria-label'),
        title: chip.getAttribute('title'),
      }));
    const due = chips(rows[1]!);
    expect(due).toEqual([{ text: expect.stringMatching(/^Solve by /), name: null, title: null }]);
    expect(chips(rows[0]!)).toEqual([
      {
        text: 'Waiting 1 h',
        name: `Waiting 1 h, since Lena P.’s message at ${at}`,
        title: `Waiting 1 h, since Lena P.’s message at ${at}`,
      },
      due[0],
    ]);
    expect(chips(rows[2]!).map((chip) => chip.text)).toEqual(['Waiting 1 h']);
    expect(chips(rows[2]!)[0]!.name).toBeNull();
    expect(chips(rows[3]!)[0]).toEqual({
      text: 'Waiting 1 h',
      name: 'Waiting 1 h',
      title: 'Waiting 1 h',
    });
    // The waiting group's last head says both; the replied group's stays Due.
    const head = (section: string) =>
      text(el.querySelector(`section[aria-labelledby="${section}"] th:last-child`));
    expect(head('requests-waiting')).toBe('Waiting and due');
    expect(head('requests-replied')).toBe('Due');
  });

  it('opens the request on a click of the waiting chip, as the rest of the row does (review I2)', async () => {
    const { el, harness } = await render('/projects/FLT/requests', {
      'GET /projects/FLT/requests': ok({
        ...QUEUE,
        waiting: [
          row('FLT-240', 'Route export leaves out the last stop', {
            clock: {
              kind: 'due',
              target: 'solve',
              at: '2026-12-18T13:00:00.000Z',
              soonAt: '2026-12-18T07:00:00.000Z',
            },
            replied: true,
            waitingSince: '2026-12-17T09:00:00.000Z',
          }),
        ],
      }),
    });
    el.querySelector<HTMLElement>('td.due app-request-time.wait')!.click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/issues/FLT-240');
  });

  it('notes the request it follows under the title', async () => {
    const { el, text } = await render('/projects/FLT/requests', {
      'GET /projects/FLT/requests': ok({
        ...QUEUE,
        waiting: [
          row('FLT-257', 'Wrong depot is back on van WX 4420', {
            note: {
              kind: 'follows',
              number: 10,
              key: 'DSP-54',
              solvedAt: '2026-12-15T12:00:00.000Z',
            },
          }),
          row('FLT-258', 'Wrong depot on van WX 4421', {
            note: { kind: 'follows', number: 10, key: 'DSP-54', solvedAt: null },
          }),
          // A request of a project the reader cannot see: its number only.
          row('FLT-259', 'Gate 3 scanner offline', {
            note: { kind: 'follows', number: 10, key: null, solvedAt: null },
          }),
          row('FLT-260', 'Holiday routes do not open'),
        ],
      }),
    });
    const titles = [...el.querySelectorAll('section[aria-labelledby="requests-waiting"] td.title')];
    expect(titles.map((td) => text(td.querySelector('.note')) || null)).toEqual([
      'Follows DSP-54, solved Tue 15 Dec',
      'Follows DSP-54',
      'Follows request 10',
      null,
    ]);
    // The title stays the row link's only words.
    expect(titles.map((td) => text(td.querySelector('a.row-link')))).toEqual([
      'Wrong depot is back on van WX 4420',
      'Wrong depot on van WX 4421',
      'Gate 3 scanner offline',
      'Holiday routes do not open',
    ]);
  });

  it('says nothing waits, and is not found while the project has Customer Service off', async () => {
    const empty = await render('/projects/FLT/requests', {
      'GET /projects/FLT/requests': ok({ ...QUEUE, waiting: [], replied: [], pace: null }),
    });
    expect(empty.text(empty.el.querySelector('.none'))).toBe('Nothing waits for the team.');
    expect(empty.el.textContent).toContain('Not enough requests yet to show the pace.');
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const off = await render('/projects/FLT/requests', {});
    expect(off.text(off.el.querySelector('h1'))).toBe('Customer requests not found');
  });
});
