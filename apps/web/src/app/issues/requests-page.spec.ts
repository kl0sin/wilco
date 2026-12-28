import type { Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { Queue, QueueRow } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { ToastService } from '../toasts/toast.service';
import { NOW } from '../ui/format/now';
import { VIEWER_ZONE } from '../ui/format/request-time';
import { RequestsPage } from './requests-page';
import { settleRefusal } from './requests.store';
import { FLEET } from './testing';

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

async function render(
  url: string,
  replies: Record<string, Reply | readonly Reply[]>,
  providers: Provider[] = [],
) {
  const server = fakeServer(replies);
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'projects/:key/requests', component: RequestsPage },
        { path: 'issues/:key', children: [] },
      ]),
      { provide: NOW, useValue: () => NOW_AT },
      ...providers,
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
    // Below 1100 px of sheet the heads are gone: each name says what it is (team review minor 10).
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
      solvedWhen: 'ships',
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

  // Solved-when-shipped design, "The queue": the held requests' group, its notes and Goes out.
  const held = (key: string, title: string, more: Partial<QueueRow> = {}): QueueRow =>
    row(key, title, {
      clock: null,
      waitingSince: null,
      waitingBy: null,
      replied: true,
      done: true,
      note: { kind: 'fixed', by: ['FLT-255'], hidden: false, doneAt: '2026-12-15T14:00:00.000Z' },
      goesOut: {
        releases: [{ name: '1.1', target: '2026-12-24', project: null }],
        environment: null,
        reopened: [],
      },
      ...more,
    });
  const sections = (el: HTMLElement, text: (node: Element | null) => string | undefined) =>
    [...el.querySelectorAll('section h2')].map((h2) => text(h2));
  const lastCells = (el: HTMLElement, text: (node: Element | null) => string | undefined) =>
    [...el.querySelectorAll('section[aria-labelledby="requests-fixed"] tbody tr')].map((tr) => {
      const cell = tr.querySelector('td.due')!.cloneNode(true) as HTMLElement;
      cell.querySelectorAll('.short').forEach((node) => node.remove());
      return text(cell);
    });

  it('draws Fixed, not out yet between the two groups, absent when empty, with Goes out', async () => {
    const { el, text } = await render('/projects/FLT/requests', {
      'GET /projects/FLT/requests': ok({
        ...QUEUE,
        fixed: [
          held('FLT-242', 'Route export leaves out the last stop'),
          held('FLT-243', 'Driver app logs out every hour', {
            goesOut: {
              releases: [{ name: '1.1', target: null, project: null }],
              environment: null,
              reopened: [],
            },
          }),
          held('FLT-244', 'Wrong depot on van WX 4420', {
            goesOut: {
              releases: [
                { name: '1.1', target: '2026-12-24', project: null },
                { name: '1.2', target: '2027-01-15', project: null },
              ],
              environment: null,
              reopened: [],
            },
          }),
          held('FLT-245', 'Gate 3 scanner offline', {
            goesOut: {
              releases: [{ name: '2.0', target: null, project: 'Depot floor' }],
              environment: null,
              reopened: [],
            },
          }),
          held('FLT-246', 'Can a driver swap vans?', {
            goesOut: { releases: [], environment: 'dev', reopened: [] },
          }),
          // A release of a project the reader cannot read is never named.
          held('FLT-247', 'Holiday routes do not open', {
            goesOut: { releases: [{ hidden: true }], environment: null, reopened: [] },
          }),
          // A blocker open again since its Done comes first (owner, 2026-12-22).
          held('FLT-248', 'Yard map shows an old gate', {
            goesOut: {
              releases: [{ name: '1.1', target: '2026-12-24', project: null }],
              environment: null,
              reopened: ['FLT-256'],
            },
          }),
        ],
      }),
    });
    expect(sections(el, text)).toEqual([
      'Waiting for the team',
      'Fixed, not out yet',
      'The team replied',
    ]);
    expect(text(el.querySelector('section[aria-labelledby="requests-fixed"] .lead'))).toBe(
      'Done, with a fix not shipped yet. The customer hears it is solved when the fix ships.',
    );
    expect(text(el.querySelector('section[aria-labelledby="requests-fixed"] th:last-child'))).toBe(
      'Goes out',
    );
    expect(lastCells(el, text)).toEqual([
      'Goes out with 1.1, Thu 24 Dec',
      'Goes out with 1.1',
      'Goes out with 1.1 and 1.2',
      'Goes out with Depot floor 2.0',
      'Its fix is on dev',
      'Goes out with work in another project',
      'Waits for FLT-256, open again',
    ]);
    // The key in one piece (review d2 minor).
    expect(
      [
        ...el.querySelectorAll(
          'section[aria-labelledby="requests-fixed"] td.due .full app-whole-keys .key',
        ),
      ].map((key) => key.textContent),
    ).toEqual(['FLT-256']);
    expect(el.textContent).not.toMatch(/\b7 (requests|fixed)\b/);
    TestBed.resetTestingModule();
    const empty = await render('/projects/FLT/requests', {
      'GET /projects/FLT/requests': ok(QUEUE),
    });
    expect(sections(empty.el, empty.text)).toEqual(['Waiting for the team', 'The team replied']);
  });

  it('notes a row by the first that applies: wrote, follows, fixed', async () => {
    const wrote = (after: 'fixed' | 'solved' | 'closed', text: string) =>
      ({ kind: 'wrote', after, text }) as const;
    const waitingDone = { done: true, clock: null, replied: true };
    const { el, text } = await render('/projects/FLT/requests', {
      'GET /projects/FLT/requests': ok({
        ...QUEUE,
        waiting: [
          row('FLT-250', 'Route export leaves out the last stop', {
            ...waitingDone,
            note: wrote('fixed', 'Is it in the next update…'),
          }),
          row('FLT-251', 'Driver app logs out every hour', {
            ...waitingDone,
            note: wrote('solved', 'One van still misses its last stop…'),
          }),
          row('FLT-252', 'Gate 3 scanner offline', {
            ...waitingDone,
            note: wrote('closed', 'Thank you, we will tell the drivers.'),
          }),
          row('FLT-253', 'Wrong depot is back on van WX 4420', {
            note: { kind: 'follows', number: 10, key: 'DSP-54', solvedAt: null },
          }),
        ],
        fixed: [
          held('FLT-254', 'Holiday routes do not open', {
            note: {
              kind: 'fixed',
              by: ['FLT-255', 'FLT-256'],
              hidden: false,
              doneAt: '2026-12-15T14:00:00.000Z',
            },
          }),
          // Nothing else blocks it: when it was Done alone.
          held('FLT-257', 'Can a driver swap vans?', {
            note: { kind: 'fixed', by: [], hidden: false, doneAt: '2026-12-15T14:00:00.000Z' },
          }),
          // What blocks it the reader cannot read is "work in another project", never its key.
          held('FLT-258', 'Invoice export misses the VAT number', {
            note: { kind: 'fixed', by: [], hidden: true, doneAt: '2026-12-08T14:00:00.000Z' },
          }),
          held('FLT-259', 'Depot gate list is out of date', {
            note: {
              kind: 'fixed',
              by: ['FLT-260'],
              hidden: true,
              doneAt: '2026-12-15T14:00:00.000Z',
            },
          }),
        ],
      }),
    });
    const notes = (section: string) =>
      [...el.querySelectorAll(`section[aria-labelledby="${section}"] td.title`)].map((td) =>
        text(td.querySelector('.note')),
      );
    expect(notes('requests-waiting')).toEqual([
      'Wrote while its fix is on its way: “Is it in the next update…”',
      'Wrote after it was solved: “One van still misses its last stop…”',
      'Wrote after it was closed: “Thank you, we will tell the drivers.”',
      'Follows DSP-54',
    ]);
    expect(notes('requests-fixed')).toEqual([
      'Fixed by FLT-255 and FLT-256, Done Tue',
      'Done Tue',
      'Fixed by work in another project, Done Tue 8 Dec',
      'Fixed by FLT-260 and work in another project, Done Tue',
    ]);
    // Only a follow-up's note carries the link glyph.
    expect(
      [...el.querySelectorAll('td.title .note')].map((note) => !!note.querySelector('app-icon')),
    ).toEqual([false, false, false, true, false, false, false, false]);
    // Each key in one piece: it never breaks at its hyphen (review d2 minor).
    expect(
      [...el.querySelectorAll('td.title .note app-whole-keys .key')].map((key) => key.textContent),
    ).toEqual(['DSP-54', 'FLT-255', 'FLT-256', 'FLT-260']);
  });

  it('a done waiting row shows Waiting <time> in its due cell from waitingSince, never Replied <date>, first reply or not', async () => {
    const since = '2026-12-17T09:00:00.000Z';
    const { el, text } = await render('/projects/FLT/requests', {
      'GET /projects/FLT/requests': ok({
        ...QUEUE,
        waiting: [
          row('FLT-260', 'Route export leaves out the last stop', {
            done: true,
            clock: null,
            replied: true,
            waitingSince: since,
          }),
          row('FLT-261', 'Driver app logs out every hour', {
            done: true,
            clock: null,
            replied: false,
            waitingSince: since,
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
    const cells = [
      ...el.querySelectorAll('section[aria-labelledby="requests-waiting"] tbody td.due'),
    ];
    for (const cell of cells) {
      expect(text(cell.querySelector('app-request-time .full'))).toBe('Waiting 1 h');
      expect(cell.querySelector('app-request-time')?.getAttribute('title')).toBe(
        `Waiting 1 h, since Lena P.’s message at ${at}`,
      );
      expect(text(cell)).not.toMatch(/Replied/);
    }
    expect(cells).toHaveLength(2);
  });

  // A week to answer (solved-when-shipped plan, Task 4.5): Nothing to answer on a done waiting row, for whoever may reply.
  const asRole = (role: 'Member' | 'Viewer') => ({ 'GET /projects/FLT': ok({ ...FLEET, role }) });
  const doneRow = (key: string, title: string, text: string) =>
    row(key, title, {
      done: true,
      clock: null,
      replied: true,
      note: { kind: 'wrote', after: 'solved', text },
    });
  const SETTLING: Queue = {
    ...QUEUE,
    waiting: [
      doneRow('FLT-251', 'Route export leaves out the last stop', 'One van still misses…'),
      doneRow('FLT-252', 'Driver app logs out every hour', 'Thank you, we will tell the drivers.'),
      row('FLT-228', 'Can a driver swap vans?'),
    ],
  };
  const buttons = (el: HTMLElement) =>
    [...el.querySelectorAll<HTMLButtonElement>('tbody button')].filter(
      (button) => button.textContent?.trim() === 'Nothing to answer',
    );
  it('offers Nothing to answer only on a done waiting row, says it in a toast with Undo, and moves focus to the next title or the heading', async () => {
    const show = vi.fn();
    const url = '/issues/FLT-251/request/nothing-to-answer';
    const { el, harness, server } = await render(
      '/projects/FLT/requests',
      {
        'GET /projects/FLT/requests': [
          ok(SETTLING),
          ok({ ...SETTLING, waiting: SETTLING.waiting.slice(1) }),
          ok(SETTLING),
          ok({ ...SETTLING, waiting: [] }),
        ],
        [`POST ${url}`]: { status: 204 },
        [`DELETE ${url}`]: { status: 204 },
        'POST /issues/FLT-252/request/nothing-to-answer': { status: 204 },
        ...asRole('Member'),
      },
      [{ provide: ToastService, useValue: { show } }],
    );
    const rows = [...el.querySelectorAll('section[aria-labelledby="requests-waiting"] tbody tr')];
    expect(rows.map((tr) => tr.querySelectorAll('button').length)).toEqual([1, 1, 0]);
    const first = buttons(el)[0]!;
    expect(first.getAttribute('type')).toBe('button');
    first.click();
    await harness.fixture.whenStable();
    expect(server.calls.filter((call) => call.method !== 'GET').map((call) => call.path)).toEqual([
      url,
    ]);
    expect(show).toHaveBeenCalledWith('Nothing to answer on FLT-251.', 'done', undefined, {
      label: 'Undo',
      run: expect.any(Function),
    });
    // FLT-252 took its place: its title has the focus.
    expect(document.activeElement?.textContent?.trim()).toBe('Driver app logs out every hour');
    // Undo puts the wait back and reads the queue again.
    (show.mock.calls[0]![3] as { run: () => void }).run();
    await harness.fixture.whenStable();
    expect(
      server.calls.filter((call) => call.method === 'DELETE').map((call) => call.path),
    ).toEqual([url]);
    expect(buttons(el)).toHaveLength(2);
    // The last one: focus on the group's heading.
    buttons(el)[1]!.click();
    await harness.fixture.whenStable();
    expect(document.activeElement?.id).toBe('requests-waiting');
    // Four queue reads, one project read: the role is read once for the page (review d4, minor 7).
    expect(server.calls.filter((call) => call.path === '/projects/FLT')).toHaveLength(1);
  });
  it('says a refusal plainly and reads the queue again', async () => {
    const show = vi.fn();
    const { el, harness, server } = await render(
      '/projects/FLT/requests',
      {
        'GET /projects/FLT/requests': ok(SETTLING),
        'POST /issues/FLT-251/request/nothing-to-answer': {
          status: 409,
          body: { statusCode: 409, code: 'nothing_waits', message: 'Nothing waits.' },
        },
        ...asRole('Member'),
      },
      [{ provide: ToastService, useValue: { show } }],
    );
    buttons(el)[0]!.click();
    await harness.fixture.whenStable();
    expect(show).toHaveBeenCalledWith('Nothing waits on FLT-251 any more.', 'failure');
    expect(server.calls.filter((call) => call.path === '/projects/FLT/requests')).toHaveLength(2);
    // A refusal may come from a changed role: the reload after it reads the project again (CS D2 review, minor 2).
    expect(server.calls.filter((call) => call.path === '/projects/FLT')).toHaveLength(2);
  });
  it('takes the buttons away once a refusal shows the reader is a Viewer now', async () => {
    const show = vi.fn();
    const { el, harness, server } = await render(
      '/projects/FLT/requests',
      {
        'GET /projects/FLT/requests': ok(SETTLING),
        'POST /issues/FLT-251/request/nothing-to-answer': {
          status: 403,
          body: { statusCode: 403, code: 'forbidden', message: 'Forbidden.' },
        },
        'GET /projects/FLT': [ok({ ...FLEET, role: 'Member' }), ok({ ...FLEET, role: 'Viewer' })],
      },
      [{ provide: ToastService, useValue: { show } }],
    );
    expect(buttons(el).length).toBeGreaterThan(0);
    buttons(el)[0]!.click();
    await harness.fixture.whenStable();
    expect(show).toHaveBeenCalledWith('You may not change FLT-251.', 'failure');
    expect(buttons(el)).toHaveLength(0);
    expect(server.calls.filter((call) => call.path === '/projects/FLT')).toHaveLength(2);
  });
  // The role is read once per project (review d4, minor 7), and again for another project (CS D2 review, minor 3).
  it('reads the project once with its queue, and the next project when the page moves to it', async () => {
    const { harness, server } = await render('/projects/FLT/requests', {
      'GET /projects/FLT/requests': ok(SETTLING),
      ...asRole('Member'),
      'GET /projects/DSP/requests': ok(SETTLING),
      'GET /projects/DSP': ok({ ...FLEET, key: 'DSP', role: 'Member' }),
    });
    await harness.navigateByUrl('/projects/DSP/requests');
    await harness.fixture.whenStable();
    expect(server.calls.filter((call) => call.path === '/projects/FLT')).toHaveLength(1);
    expect(server.calls.filter((call) => call.path === '/projects/DSP')).toHaveLength(1);
    expect(server.calls.filter((call) => call.path === '/projects/DSP/requests')).toHaveLength(1);
  });
  // An Undo after the customer wrote again (review d4, minor 6): the refusal names who wrote, never "it moved"; the wait is back, so it is said in the plain tone, not the failure's (minors round review, minor 5).
  it('says who wrote again when an Undo comes too late, plainly, else that the request moved', () => {
    const refusal = { statusCode: 409, code: 'moved_meanwhile', message: 'Moved.' };
    expect(settleRefusal('FLT-251', { ...refusal, wrote: 'Lena P.' })).toEqual({
      text: 'Lena P. wrote again on FLT-251; it waits for the team.',
      tone: 'done',
    });
    expect(settleRefusal('FLT-251', refusal)).toEqual({
      text: 'FLT-251 moved meanwhile. The wait was not put back.',
      tone: 'failure',
    });
  });
  it('says an Undo the customer beat to it in the plain tone', async () => {
    const show = vi.fn();
    const url = '/issues/FLT-251/request/nothing-to-answer';
    const { harness, el } = await render(
      '/projects/FLT/requests',
      {
        'GET /projects/FLT/requests': ok(SETTLING),
        [`POST ${url}`]: { status: 204 },
        [`DELETE ${url}`]: {
          status: 409,
          body: { statusCode: 409, code: 'moved_meanwhile', message: 'Moved.', wrote: 'Lena P.' },
        },
        ...asRole('Member'),
      },
      [{ provide: ToastService, useValue: { show } }],
    );
    buttons(el)[0]!.click();
    await harness.fixture.whenStable();
    (show.mock.calls[0]![3] as { run: () => void }).run();
    await harness.fixture.whenStable();
    expect(show).toHaveBeenLastCalledWith(
      'Lena P. wrote again on FLT-251; it waits for the team.',
      'done',
    );
  });
  it('offers nothing to a Viewer', async () => {
    const { el } = await render('/projects/FLT/requests', {
      'GET /projects/FLT/requests': ok(SETTLING),
      ...asRole('Viewer'),
    });
    expect(buttons(el)).toHaveLength(0);
  });
  it('says the foot’s week sentence', async () => {
    const { el, text } = await render('/projects/FLT/requests', {
      'GET /projects/FLT/requests': ok(QUEUE),
    });
    expect(text(el.querySelector('.hint'))).toBe(
      'A message after “solved” brings a request back here for a week after it was solved. Solved requests leave this list. The issue list’s From customers finds them.',
    );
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
