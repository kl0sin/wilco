import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { IssueListItem } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { ToastService } from '../toasts/toast.service';
import { NO_FILTERS, type Filters } from './filters';
import { IssueListStore, listItemOf } from './issue-list.store';
import { fyAct, fyAt, fyItem, FY_PIOTR } from '../for-you/testing';
import { ForYouClient } from '../session/for-you.client';
import { nextFor } from '../session/for-you-words';
import { FLEET, fleetIssue, listItem, status, type } from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const page = (items: IssueListItem[], nextCursor: string | null = null) =>
  ok({ items, nextCursor });
const bug = listItem(fleetIssue());
const task = listItem(
  fleetIssue({ id: '019aa0c0-0000-7000-8000-000000000510', key: 'FLT-450', type: type('Task') }),
);
const done = listItem(
  fleetIssue({
    id: '019aa0c0-0000-7000-8000-000000000511',
    key: 'FLT-451',
    status: status('Done'),
  }),
);
const filters = (patch: Partial<Filters>): Filters => ({ ...NO_FILTERS, ...patch });
const BUGS = filters({ text: 'sign in', type: ['Bug'], status: ['In progress', 'To do'] });
const BUGS_QUERY = 'text=sign%20in&status=In%20progress&status=To%20do&type=Bug';

/** An answer the spec lets through when it chooses. */
function gate(): { promise: Promise<void>; open: () => void } {
  let open = () => undefined as void;
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
}

async function setup(
  routes: Record<string, Reply | readonly Reply[]>,
  held: Record<string, Promise<void>> = {},
) {
  const server = fakeServer({ 'GET /projects/FLT': ok(FLEET), ...routes });
  // Every request as it is sent, a held one too.
  const sent: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const request = `${(init?.method ?? 'GET').toUpperCase()} ${url.replace('/api/v1', '')}`;
    sent.push(request);
    await held[request];
    return server.fetch(input, init);
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      IssueListStore,
      { provide: SessionClient, useValue: { me: () => Promise.resolve(null) } },
      {
        provide: ToastService,
        useFactory: () => {
          throw new Error('The store asked for the toast service.');
        },
      },
    ],
  });
  const store = TestBed.inject(IssueListStore);
  const gets = () => server.calls.filter((call) => call.method === 'GET').map((call) => call.path);
  const keys = () => store.items().map((item) => item.key);
  return { store, server, gets, keys, sent };
}

/** What needs the person on the list: FLT-449, assigned to them. */
const NEEDS = ok({
  readAt: '2026-11-30T09:00:00.000Z',
  look: null,
  needs: [fyItem('FLT-449', 'Sign-in loop', [fyAct('assigned_you', FY_PIOTR, fyAt(30, 8, 52))])],
  follow: [],
  older: { needs: false, follow: false },
});
const NONE = ok({
  readAt: '2026-11-30T09:00:00.000Z',
  look: null,
  needs: [],
  follow: [],
  older: { needs: false, follow: false },
});

describe('IssueListStore and the foot lines (For you plan, task 5.1)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads what needs the person with the rows, keyed by issue, and again with each new read of the rows', async () => {
    const { store, gets } = await setup({
      'GET /projects/FLT/issues': page([bug, task]),
      [`GET /projects/FLT/issues?${BUGS_QUERY}`]: page([bug]),
      'GET /me/for-you?project=FLT': [NEEDS, NONE],
    });
    await store.load('FLT');
    expect([...store.lines().keys()]).toEqual(['FLT-449']);
    await store.refresh(BUGS);
    expect(gets().filter((path) => path.startsWith('/me/for-you'))).toEqual([
      '/me/for-you?project=FLT',
      '/me/for-you?project=FLT',
    ]);
    expect(store.lines().size).toBe(0);
  });

  it('opens in place an issue the view’s frame shows, until the next read takes the server’s word (For you design, "The foot line on the work")', async () => {
    const { store } = await setup({
      'GET /projects/FLT/issues': page([bug, task]),
      [`GET /projects/FLT/issues?${BUGS_QUERY}`]: page([bug]),
      'GET /me/for-you?project=FLT': [NEEDS, NEEDS],
    });
    await store.load('FLT');
    TestBed.inject(ForYouClient).seen('FLT-449');
    expect(store.lines().get('FLT-449')?.opened).toBe(true);
    expect(nextFor(['FLT-449'], store.lines(), null)).toBeNull();
    await store.refresh(BUGS);
    expect(store.lines().get('FLT-449')?.opened).toBe(false);
  });

  it('draws no foot line and still shows the rows when that read fails', async () => {
    const { store, keys } = await setup({
      'GET /projects/FLT/issues': page([bug, task]),
      'GET /me/for-you?project=FLT': 'offline',
    });
    await store.load('FLT');
    expect(store.state()).toBe('ready');
    expect(keys()).toEqual(['FLT-449', 'FLT-450']);
    expect(store.lines().size).toBe(0);
  });
});

describe('IssueListStore with filters', () => {
  afterEach(() => vi.restoreAllMocks());

  it('asks the list with the filters as repeated keys, and with no query at all without them', async () => {
    const { store, gets, keys } = await setup({
      'GET /projects/FLT/issues': page([bug, task]),
      [`GET /projects/FLT/issues?${BUGS_QUERY}`]: page([bug]),
    });
    await store.load('FLT');
    expect(keys()).toEqual(['FLT-449', 'FLT-450']);
    await store.load('FLT', BUGS);
    expect(keys()).toEqual(['FLT-449']);
    expect(gets().filter((path) => path.includes('/issues'))).toEqual([
      '/projects/FLT/issues',
      `/projects/FLT/issues?${BUGS_QUERY}`,
    ]);
  });

  it('asks the list beside the project: a sprint from the address does not wait for it (sprints switch review I1)', async () => {
    const project = gate();
    const { store, keys, sent } = await setup(
      { 'GET /projects/FLT/issues?sprint=backlog': page([bug, task]) },
      { 'GET /projects/FLT': project.promise },
    );
    const loading = store.load('FLT', filters({ sprint: ['backlog'] }));
    await new Promise((resolve) => setTimeout(resolve));
    expect(sent.filter((request) => request.includes('/issues'))).toEqual([
      'GET /projects/FLT/issues?sprint=backlog',
    ]);
    project.open();
    await loading;
    expect(keys()).toEqual(['FLT-449', 'FLT-450']);
    expect(store.shown().sprint).toEqual(['backlog']);
  });

  it("asks an off project's list again without the address's sprint and draws only that answer (sprints switch review I1)", async () => {
    const whole = gate();
    const { store, gets, keys, sent } = await setup(
      {
        'GET /projects/FLT': ok({ ...FLEET, sprints: false }),
        'GET /projects/FLT/issues': page([bug, task, done]),
        'GET /projects/FLT/issues?sprint=backlog': page([bug, task]),
      },
      { 'GET /projects/FLT/issues': whole.promise },
    );
    const loading = store.load('FLT', filters({ sprint: ['backlog'] }));
    await vi.waitFor(() => expect(sent).toContain('GET /projects/FLT/issues'));
    // The sprint's rows are in, the whole list is not: nothing is drawn yet.
    expect([store.state(), keys()]).toEqual(['loading', []]);
    whole.open();
    await loading;
    expect(gets().filter((path) => path.includes('/issues'))).toEqual([
      '/projects/FLT/issues?sprint=backlog',
      '/projects/FLT/issues',
    ]);
    expect(keys()).toEqual(['FLT-449', 'FLT-450', 'FLT-451']);
    // The rows answer the filters asked, which Show more and a live read page from.
    expect(store.shown()).toEqual(NO_FILTERS);
  });

  it('keeps the rows while a refresh runs and replaces them when it answers', async () => {
    const answer = gate();
    const { store, gets, keys } = await setup(
      {
        'GET /projects/FLT/issues': page([bug, task]),
        'GET /projects/FLT/issues?type=Task': page([task]),
      },
      { 'GET /projects/FLT/issues?type=Task': answer.promise },
    );
    await store.load('FLT');
    const refreshed = store.refresh(filters({ type: ['Task'] }));
    expect([keys(), store.refreshing(), store.state()]).toEqual([
      ['FLT-449', 'FLT-450'],
      true,
      'ready',
    ]);
    answer.open();
    expect(await refreshed).toBe(true);
    expect([keys(), store.refreshing()]).toEqual([['FLT-450'], false]);
    // Only the list: the project is not read again.
    expect(gets().filter((path) => path === '/projects/FLT')).toHaveLength(1);
  });

  it('drops an answer older than the latest refresh', async () => {
    const slow = gate();
    const { store, keys } = await setup(
      {
        'GET /projects/FLT/issues': page([bug, task]),
        'GET /projects/FLT/issues?type=Bug': page([bug]),
        'GET /projects/FLT/issues?type=Task': page([task]),
      },
      { 'GET /projects/FLT/issues?type=Bug': slow.promise },
    );
    await store.load('FLT');
    const first = store.refresh(filters({ type: ['Bug'] }));
    expect(await store.refresh(filters({ type: ['Task'] }))).toBe(true);
    slow.open();
    expect(await first).toBeNull();
    expect([keys(), store.refreshing()]).toEqual([['FLT-450'], false]);
  });

  it('keeps the old rows and answers false when a refresh fails', async () => {
    const { store, keys } = await setup({
      'GET /projects/FLT/issues': page([bug, task]),
      'GET /projects/FLT/issues?type=Task': { status: 500 },
    });
    await store.load('FLT');
    expect(await store.refresh(filters({ type: ['Task'] }))).toBe(false);
    expect([keys(), store.refreshing(), store.state()]).toEqual([
      ['FLT-449', 'FLT-450'],
      false,
      'ready',
    ]);
  });

  it('sends the filters with the cursor on Show more and drops the cursor on a filter change', async () => {
    const { store, gets, keys } = await setup({
      'GET /projects/FLT/issues?type=Bug': page([bug], 'c1'),
      'GET /projects/FLT/issues?type=Bug&cursor=c1': page([done]),
      'GET /projects/FLT/issues?type=Task': page([task]),
    });
    await store.load('FLT', filters({ type: ['Bug'] }));
    expect(await store.more()).toBe(true);
    expect(keys()).toEqual(['FLT-449', 'FLT-451']);
    await store.refresh(filters({ type: ['Task'] }));
    expect([keys(), store.nextCursor()]).toEqual([['FLT-450'], null]);
    expect(gets().filter((path) => path.includes('/issues'))).toEqual([
      '/projects/FLT/issues?type=Bug',
      '/projects/FLT/issues?type=Bug&cursor=c1',
      '/projects/FLT/issues?type=Task',
    ]);
  });

  it('reads live every page on screen with the filters shown, quietly, after a page of Show more on its way (live updates design)', async () => {
    const paging = gate();
    const { store, gets, keys } = await setup(
      {
        'GET /projects/FLT/issues?type=Bug': [page([bug], 'c1'), page([task, bug], 'c2')],
        'GET /projects/FLT/issues?type=Bug&cursor=c1': page([done]),
        'GET /projects/FLT/issues?type=Bug&cursor=c2': page([done]),
      },
      { 'GET /projects/FLT/issues?type=Bug&cursor=c1': paging.promise },
    );
    await store.load('FLT', filters({ type: ['Bug'] }));
    const more = store.more();
    const live = store.reload();
    await new Promise((resolve) => setTimeout(resolve));
    expect(store.refreshing()).toBe(false);
    paging.open();
    expect(await more).toBe(true);
    expect(await live).toBe(true);
    expect(store.refreshing()).toBe(false);
    expect(keys()).toEqual(['FLT-450', 'FLT-449', 'FLT-451']);
    expect(gets().filter((path) => path.includes('/issues'))).toEqual([
      '/projects/FLT/issues?type=Bug',
      '/projects/FLT/issues?type=Bug&cursor=c1',
      '/projects/FLT/issues?type=Bug',
      '/projects/FLT/issues?type=Bug&cursor=c2',
    ]);
  });

  it('keeps a page of Show more pressed during a live read, whichever answers first (review 2026-12-11)', async () => {
    for (const moreFirst of [true, false]) {
      TestBed.resetTestingModule();
      const held: Record<string, Promise<void>> = {};
      const { store, keys } = await setup(
        {
          'GET /projects/FLT/issues': page([bug], 'c1'),
          'GET /projects/FLT/issues?cursor=c1': page([task]),
        },
        held,
      );
      await store.load('FLT');
      const reading = gate();
      const paging = gate();
      held['GET /projects/FLT/issues'] = reading.promise;
      held['GET /projects/FLT/issues?cursor=c1'] = paging.promise;
      const live = store.reload();
      await new Promise((resolve) => setTimeout(resolve));
      const more = store.more();
      const [first, second] = moreFirst ? [paging, reading] : [reading, paging];
      first.open();
      await new Promise((resolve) => setTimeout(resolve));
      second.open();
      await more;
      await live;
      expect(keys()).toEqual(['FLT-449', 'FLT-450']);
    }
  });

  it('reads live once the first load has answered, when asked while it was on its way (review 2026-12-12)', async () => {
    const first = gate();
    const { store, gets, keys } = await setup(
      { 'GET /projects/FLT/issues': [page([bug]), page([task, bug])] },
      { 'GET /projects/FLT/issues': first.promise },
    );
    const loading = store.load('FLT');
    const live = store.reload();
    first.open();
    await loading;
    expect(await live).toBe(true);
    expect(keys()).toEqual(['FLT-450', 'FLT-449']);
    expect(gets().filter((path) => path.includes('/issues'))).toHaveLength(2);
  });

  it('reads live once a filter change has answered, when asked while it was on its way (review 2026-12-12)', async () => {
    const changing = gate();
    const { store, keys } = await setup(
      {
        'GET /projects/FLT/issues': page([task]),
        'GET /projects/FLT/issues?type=Bug': [page([bug]), page([bug, done])],
      },
      { 'GET /projects/FLT/issues?type=Bug': changing.promise },
    );
    await store.load('FLT');
    const refreshed = store.refresh(filters({ type: ['Bug'] }));
    const live = store.reload();
    changing.open();
    expect(await refreshed).toBe(true);
    expect(await live).toBe(true);
    expect(keys()).toEqual(['FLT-449', 'FLT-451']);
  });

  it('keeps the rows and says nothing when a live read fails', async () => {
    const { store, keys } = await setup({
      'GET /projects/FLT/issues': [page([bug]), { status: 500, body: {} }],
    });
    await store.load('FLT');
    expect(await store.reload()).toBe(false);
    expect([keys(), store.state(), store.refreshing()]).toEqual([['FLT-449'], 'ready', false]);
  });

  it('pages the rows on screen after a failed refresh, not the filters that failed', async () => {
    const { store, gets, keys } = await setup({
      'GET /projects/FLT/issues': page([bug], 'c1'),
      'GET /projects/FLT/issues?cursor=c1': page([task]),
      'GET /projects/FLT/issues?status=Done': { status: 500 },
    });
    await store.load('FLT');
    expect(await store.refresh(filters({ status: ['Done'] }))).toBe(false);
    expect(await store.more()).toBe(true);
    expect(keys()).toEqual(['FLT-449', 'FLT-450']);
    expect(gets().filter((path) => path.includes('/issues'))).toEqual([
      '/projects/FLT/issues',
      '/projects/FLT/issues?status=Done',
      '/projects/FLT/issues?cursor=c1',
    ]);
  });

  it('asks for no next page while a refresh runs, and pages the rows on screen once it failed', async () => {
    const late = gate();
    const { store, gets, keys } = await setup(
      {
        'GET /projects/FLT/issues': page([bug], 'c1'),
        'GET /projects/FLT/issues?cursor=c1': page([task]),
        'GET /projects/FLT/issues?type=Task': { status: 500 },
      },
      { 'GET /projects/FLT/issues?type=Task': late.promise },
    );
    await store.load('FLT');
    const refreshed = store.refresh(filters({ type: ['Task'] }));
    expect(await store.more()).toBeNull();
    late.open();
    expect(await refreshed).toBe(false);
    expect(await store.more()).toBe(true);
    expect(keys()).toEqual(['FLT-449', 'FLT-450']);
    expect(gets().filter((path) => path.includes('/issues'))).toEqual([
      '/projects/FLT/issues',
      '/projects/FLT/issues?type=Task',
      '/projects/FLT/issues?cursor=c1',
    ]);
  });

  it('asks for the people and the labels again after a read that failed', async () => {
    const people = [{ id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null }];
    const { store } = await setup({
      'GET /projects/FLT/issues': page([bug]),
      'GET /projects/FLT/people?holders=1': [{ status: 500 }, ok(people)],
      'GET /projects/FLT/labels': [{ status: 500 }, ok(['sso'])],
    });
    await store.load('FLT');
    await Promise.all([store.loadPeople(), store.loadLabels()]);
    expect([store.people(), store.labels()]).toEqual([null, null]);
    await Promise.all([store.loadPeople(), store.loadLabels()]);
    expect([store.people(), store.labels()]).toEqual([people, ['sso']]);
  });

  it('inserts a created issue only when it matches the filters', async () => {
    const created = fleetIssue({
      id: '019aa0c0-0000-7000-8000-000000000520',
      key: 'FLT-452',
      title: 'Crew switcher',
      type: type('Task'),
    });
    const { store, keys } = await setup({
      'GET /projects/FLT/issues?type=Bug': page([bug, done]),
      'POST /projects/FLT/issues': { status: 201, body: created },
    });
    await store.load('FLT', filters({ type: ['Bug'] }));
    const hidden = await store.add({ title: 'Crew switcher' }, () => false);
    expect([hidden.ok, keys()]).toEqual([true, ['FLT-449', 'FLT-451']]);
    await store.add({ title: 'Crew switcher' }, () => true);
    expect(keys()).toEqual(['FLT-449', 'FLT-452', 'FLT-451']);
  });

  it('reads live again when an issue made here answered while the read was on its way, so the new row never leaves (night 2026-12-13)', async () => {
    const created = fleetIssue({
      id: '019aa0c0-0000-7000-8000-000000000520',
      key: 'FLT-452',
      title: 'Crew switcher',
      type: type('Task'),
    });
    const held: Record<string, Promise<void>> = {};
    const { store, keys } = await setup(
      {
        'GET /projects/FLT/issues': [
          page([bug, done]),
          page([bug, done]),
          page([bug, listItemOf(created), done]),
        ],
        'POST /projects/FLT/issues': { status: 201, body: created },
      },
      held,
    );
    await store.load('FLT');
    const reading = gate();
    held['GET /projects/FLT/issues'] = reading.promise;
    const live = store.reload();
    await new Promise((resolve) => setTimeout(resolve));
    await store.add({ title: 'Crew switcher' });
    expect(keys()).toEqual(['FLT-449', 'FLT-452', 'FLT-451']);
    reading.open();
    expect(await live).toBe(true);
    expect(keys()).toEqual(['FLT-449', 'FLT-452', 'FLT-451']);
  });

  it('loads the people and the labels once per project, only when asked', async () => {
    const people = [{ id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null }];
    const { store, gets } = await setup({
      'GET /projects/FLT/issues': page([bug]),
      'GET /projects/FLT/people?holders=1': ok(people),
      'GET /projects/FLT/labels': ok(['auth', 'sso']),
    });
    await store.load('FLT');
    expect([store.people(), store.labels()]).toEqual([null, null]);
    await Promise.all([store.loadPeople(), store.loadPeople(), store.loadLabels()]);
    await store.loadLabels();
    expect([store.people(), store.labels()]).toEqual([people, ['auth', 'sso']]);
    expect(gets().filter((path) => /people|labels/.test(path))).toEqual([
      '/projects/FLT/people?holders=1',
      '/projects/FLT/labels',
    ]);
  });
});

// Issue preview plan, task 2a.5 (design call 41): a change made in the preview patches its row.
describe('IssueListStore, a row patched from an issue', () => {
  afterEach(() => vi.restoreAllMocks());
  it('puts the answered issue in its row and leaves the others and a row not in the list alone', async () => {
    const first = listItem(fleetIssue());
    const second = listItem(
      fleetIssue({
        id: '019aa0c0-0000-7000-8000-000000000501',
        key: 'FLT-450',
        title: 'Token expiry',
      }),
    );
    const { store } = await setup({
      'GET /projects/FLT/issues': ok({ items: [first, second], nextCursor: null }),
    });
    await store.load('FLT');
    store.patch(
      fleetIssue({ title: 'Sign-in loop on tablets', status: status('In progress'), version: 9 }),
    );
    store.patch(fleetIssue({ id: '019aa0c0-0000-7000-8000-000000000999', key: 'FLT-999' }));
    expect(store.items().map((item) => `${item.key} ${item.title} ${item.status.name}`)).toEqual([
      'FLT-449 Sign-in loop on tablets In progress',
      `FLT-450 Token expiry ${second.status.name}`,
    ]);
  });
});
