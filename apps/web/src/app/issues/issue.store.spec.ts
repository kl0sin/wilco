import { TestBed } from '@angular/core/testing';
import type {
  ActivityItem,
  ActivityShow,
  Comment,
  IssueLink,
  Me,
  ProjectListItem,
} from '@wilco/contracts';
import { provideRouter } from '@angular/router';
import { ApiClient } from '../api/api-client';
import { callsBut, fakeServer, type Reply } from '../api/testing';
import { ToastService } from '../toasts/toast.service';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { IssueStore } from './issue.store';
import {
  CUSTOMER,
  DUE,
  EPICS,
  ESTIMATE,
  FLEET,
  HANDOVER,
  OFFLINE,
  SPRINTS,
  fleetIssue,
  issueLink,
  status,
  type,
} from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const refused = (status: number, code: string, extra: object = {}): Reply => ({
  status,
  body: { statusCode: status, code, message: 'Refused.', ...extra },
});
const CONFLICT = refused(409, 'version_conflict', { version: 5 });
/** The project's people as the server answers them: who can read it, disabled people left out. */
const PEOPLE = [
  { id: ANNA.user.id, name: 'Anna K.', image: null },
  { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null },
];
const FORBIDDEN = refused(403, 'forbidden');
const fresh = fleetIssue({ version: 5, title: 'Sign-in loop, as Piotr left it' });

/** No toast service and no signed-in session: the store needs neither. `hold` keeps every write unanswered until it is released. */
async function setup(
  routes: Record<string, Reply | readonly Reply[]>,
  hold?: Promise<void>,
  show?: ActivityShow,
  me: Me | null = null,
) {
  const server = fakeServer({
    'GET /issues/FLT-449': [ok(fleetIssue()), ok(fresh)],
    'GET /projects/FLT': ok(FLEET),
    'GET /issues/FLT-449/activity': ok({ items: [], nextCursor: null }),
    'GET /projects/FLT/people': ok(PEOPLE),
    'GET /issues/FLT-449/links': ok({ items: [] }),
    ...routes,
  });
  let held = 0;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (hold && init?.method !== undefined && init.method !== 'GET') {
      held++;
      await hold;
    }
    return server.fetch(input, init);
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      IssueStore,
      // The API client reads the session again after a 401 or a 403: the stub answers that nobody is signed in.
      { provide: SessionClient, useValue: { me: () => Promise.resolve(me) } },
      {
        provide: ToastService,
        useFactory: () => {
          throw new Error('The store asked for the toast service.');
        },
      },
    ],
  });
  if (me) await TestBed.inject(SessionStore).load();
  const store = TestBed.inject(IssueStore);
  // The page sets the remembered filter before it loads (plan task 2.2).
  if (show) store.show.set(show);
  await store.load('FLT-449');
  const writes = () => callsBut(server.calls, 'seen').filter((call) => call.method !== 'GET');
  return { store, server, writes, held: () => held };
}

describe('IssueStore', () => {
  afterEach(() => vi.restoreAllMocks());
  it('reads the issue, its links and Activity live, quietly, after its own writes, and answers what came (live updates design)', async () => {
    let open = () => undefined as void;
    const hold = { promise: new Promise<void>((resolve) => (open = resolve)), open: () => open() };
    const entry = {
      type: 'change' as const,
      requestId: '019aa0c0-0000-7000-8000-000000000611',
      occurredAt: '2026-11-23T09:01:00.000Z',
      actor: PEOPLE[0] ?? null,
      via: 'web' as const,
      clientName: null,
      changes: [],
    };
    const { store, server } = await setup(
      {
        'GET /issues/FLT-449/activity': [
          ok({ items: [], nextCursor: null }),
          ok({ items: [entry], nextCursor: null }),
        ],
        'PATCH /issues/FLT-449': ok(fresh),
      },
      hold.promise,
    );
    const before = store.issue();
    const saving = store.update({ title: 'Mine' });
    const live = store.live();
    await new Promise((resolve) => setTimeout(resolve));
    const reads = server.calls.filter((call) => call.path === '/issues/FLT-449').length;
    hold.open();
    await saving;
    const answer = await live;
    // The live read waited for the write: its own reads came first.
    expect(server.calls.filter((call) => call.path === '/issues/FLT-449').length).toBeGreaterThan(
      reads,
    );
    expect(answer?.before).not.toBe(before);
    expect(store.state()).toBe('ready');
  });

  it('keeps a newer confirmed version over a live answer that left before it (review 2026-12-11)', async () => {
    const { store, server } = await setup({
      'GET /issues/FLT-449': [ok(fleetIssue({ version: 4 })), ok(fleetIssue({ version: 4 }))],
      'PATCH /issues/FLT-449': ok(fleetIssue({ version: 6, title: 'Mine' })),
    });
    let open = () => undefined as void;
    const gate = new Promise<void>((resolve) => (open = resolve));
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if ((init?.method ?? 'GET') === 'GET' && String(input).endsWith('/issues/FLT-449'))
        await gate;
      return server.fetch(input, init);
    });
    const live = store.live();
    await new Promise((resolve) => setTimeout(resolve));
    await store.update({ title: 'Mine' });
    expect(store.issue()?.version).toBe(6);
    open();
    await live;
    expect(store.issue()?.version).toBe(6);
    expect(store.issue()?.title).toBe('Mine');
  });

  it('sends a save begun while a quiet read again was on its way, and the read never paints the old value over it (review P1)', async () => {
    const { store, server, writes } = await setup({
      'PATCH /issues/FLT-449': ok(fleetIssue({ version: 6, title: 'Mine' })),
    });
    let open = () => undefined as void;
    const gate = new Promise<void>((resolve) => (open = resolve));
    let asked = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if ((init?.method ?? 'GET') === 'GET' && String(input).endsWith('/issues/FLT-449')) {
        asked = true;
        await gate;
      }
      return server.fetch(input, init);
    });
    const reading = store.load('FLT-449', true);
    await vi.waitFor(() => expect(asked).toBe(true));
    // Saved while the read, which left before it, is held.
    expect(await store.update({ title: 'Mine' })).toEqual({ ok: true });
    open();
    await reading;
    expect([writes().length, store.issue()?.title, store.issue()?.version]).toEqual([1, 'Mine', 6]);
  });

  it('reads live once the page’s load has answered, when asked while it was on its way (review 2026-12-12)', async () => {
    const { store, server } = await setup({
      'GET /issues/FLT-449': [ok(fleetIssue()), ok(fleetIssue()), ok(fresh)],
    });
    let open = () => undefined as void;
    const gate = new Promise<void>((resolve) => (open = resolve));
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if ((init?.method ?? 'GET') === 'GET' && String(input).endsWith('/issues/FLT-449'))
        await gate;
      return server.fetch(input, init);
    });
    const loading = store.load('FLT-449');
    const live = store.live();
    open();
    await loading;
    expect((await live)?.before.version).toBe(fleetIssue().version);
    expect(store.issue()).toEqual(fresh);
    expect(server.calls.filter((call) => call.path === '/issues/FLT-449')).toHaveLength(3);
  });

  it('draws a live change in Details and its Activity entry together (flaky-axe minor)', async () => {
    const entry = {
      type: 'change' as const,
      requestId: '019aa0c0-0000-7000-8000-000000000612',
      occurredAt: '2026-11-23T09:02:00.000Z',
      actor: PEOPLE[1] ?? null,
      via: 'web' as const,
      clientName: null,
      changes: [],
    };
    const { store, server } = await setup({
      'GET /issues/FLT-449/activity': [
        ok({ items: [], nextCursor: null }),
        ok({ items: [entry], nextCursor: null }),
      ],
    });
    let open = () => undefined as void;
    const gate = new Promise<void>((resolve) => (open = resolve));
    let asked = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (String(input).includes('/issues/FLT-449/activity')) {
        asked = true;
        await gate;
      }
      return server.fetch(input, init);
    });
    const live = store.live();
    await vi.waitFor(() => expect(asked).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    // The issue's answer is in, its Activity's not yet: Details waits for it.
    expect(store.issue()?.version).toBe(fleetIssue().version);
    open();
    expect((await live)?.fresh).toHaveLength(1);
    expect(store.issue()).toEqual(fresh);
  });

  describe('ends a live read it drops without waiting for Activity, and draws nothing from it (minors line 184)', () => {
    const entry = {
      type: 'change' as const,
      requestId: '019aa0c0-0000-7000-8000-000000000613',
      occurredAt: '2026-11-23T09:03:00.000Z',
      actor: PEOPLE[1] ?? null,
      via: 'web' as const,
      clientName: null,
      changes: [],
    };
    const activity = {
      'GET /issues/FLT-449/activity': [
        ok({ items: [], nextCursor: null }),
        ok({ items: [entry], nextCursor: null }),
      ],
    };
    // Holds the live read's Activity answer, which brings an entry, and with `issueToo` the issue's; set up after the page's load.
    const hold = (issueToo = false) => {
      const gate = () => {
        let open = () => undefined as void;
        const held = new Promise<void>((resolve) => (open = resolve));
        return { held, open };
      };
      const issue = gate();
      const answer = gate();
      const state = { issueAsked: false, activityAnswered: false };
      const fetch = vi.mocked(globalThis.fetch).getMockImplementation()!;
      vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
        const path = String(input);
        if (path.includes('/issues/FLT-449/activity')) {
          await answer.held;
          const reply = await fetch(input, init);
          state.activityAnswered = true;
          return reply;
        }
        if (issueToo && (init?.method ?? 'GET') === 'GET' && path.endsWith('/issues/FLT-449')) {
          state.issueAsked = true;
          await issue.held;
        }
        return fetch(input, init);
      });
      return { state, openIssue: issue.open, openActivity: answer.open };
    };
    const ended = (live: Promise<unknown>) => {
      const state = { ended: false };
      void live.then(() => (state.ended = true));
      return state;
    };

    it('when a write began while the issue was read', async () => {
      let release = () => undefined as void;
      const writes = new Promise<void>((resolve) => (release = resolve));
      const { store } = await setup(
        { ...activity, 'PATCH /issues/FLT-449': ok(fleetIssue({ version: 6, title: 'Mine' })) },
        writes,
      );
      const { state, openIssue, openActivity } = hold(true);
      const live = store.live();
      const read = ended(live);
      await vi.waitFor(() => expect(state.issueAsked).toBe(true));
      const saving = store.update({ title: 'Mine' });
      openIssue();
      // Activity's answer is still held.
      await vi.waitFor(() => expect(read.ended).toBe(true));
      expect(await live).toBeNull();
      openActivity();
      await vi.waitFor(() => expect(state.activityAnswered).toBe(true));
      expect(store.activity()).toEqual([]);
      release();
      expect(await saving).toEqual({ ok: true });
    });

    it.each([
      ['an older version than the page holds', ok(fleetIssue({ version: 4 }))],
      ['a failed issue read', refused(500, 'internal')],
    ])('when the issue answers %s', async (_, answer) => {
      const { store } = await setup({
        ...activity,
        'GET /issues/FLT-449': [ok(fleetIssue({ version: 5 })), answer],
      });
      const { state, openActivity } = hold();
      const live = store.live();
      const read = ended(live);
      await vi.waitFor(() => expect(read.ended).toBe(true));
      expect(await live).toBeNull();
      openActivity();
      await vi.waitFor(() => expect(state.activityAnswered).toBe(true));
      expect([store.issue()?.version, store.activity()]).toEqual([5, []]);
    });

    it('and draws nothing when a write began while Activity was read after the issue', async () => {
      const { store } = await setup({
        ...activity,
        'PATCH /issues/FLT-449': ok(fleetIssue({ version: 6, title: 'Mine' })),
      });
      const { openActivity } = hold();
      // The issue passed its first check (the live read's first ask of `busy`): a write begins while Activity is on its way.
      const busy = store.busy.bind(store);
      let saving: Promise<unknown> | undefined;
      vi.spyOn(store, 'busy').mockImplementation(() => {
        saving ??= Promise.resolve().then(() => store.update({ title: 'Mine' }));
        return busy();
      });
      const live = store.live();
      await vi.waitFor(() => expect(saving).toBeDefined());
      openActivity();
      expect(await live).toBeNull();
      expect(await saving).toEqual({ ok: true });
      expect([store.issue()?.title, store.issue()?.version]).toEqual(['Mine', 6]);
    });
  });

  it('shows what a reload would when the issue is gone on a live read', async () => {
    const { store } = await setup({
      'GET /issues/FLT-449': [ok(fleetIssue()), refused(404, 'issue_not_found')],
    });
    expect(await store.live()).toBeNull();
    expect(store.state()).toBe('missing');
  });

  it("loads the assignees from the project's people, after the issue", async () => {
    const { store, server } = await setup({});
    const paths = server.calls.map((call) => call.path);
    expect([
      store.people().map((person) => person.name),
      paths.indexOf('/issues/FLT-449') < paths.indexOf('/projects/FLT/people'),
      paths.includes('/users'),
    ]).toEqual([['Anna K.', 'Piotr'], true, false]);
  });
  // Epics plan task 1.9: an answer with an epic, a colour and counts parses.
  it('parses an issue answer with its epic, its colour and its counts', async () => {
    const driver = { key: 'FLT-180', title: 'Driver app works offline', color: 'violet' as const };
    const answer = fleetIssue({
      parentId: '019aa0c0-0000-7000-8000-000000000180',
      parent: driver,
      epicColor: 'plum',
      children: { todo: 3, inProgress: 2, done: 1 },
    });
    const { store } = await setup({ 'GET /issues/FLT-449': ok(answer) });
    const issue = store.issue();
    expect([store.state(), issue?.parent, issue?.epicColor, issue?.children]).toEqual([
      'ready',
      driver,
      'plum',
      { todo: 3, inProgress: 2, done: 1 },
    ]);
  });
  it('keeps working with "Unassigned" only when the people could not be loaded', async () => {
    const { store } = await setup({ 'GET /projects/FLT/people': { status: 500, body: '' } });
    expect([store.state(), store.people(), store.issue()?.key]).toEqual(['ready', [], 'FLT-449']);
  });
  it('reads the project again after a 403 forbidden and puts back the confirmed issue', async () => {
    const { store, writes, server } = await setup({
      'GET /projects/FLT': [ok(FLEET), ok({ ...FLEET, role: 'Viewer' })],
      'PATCH /issues/FLT-449': FORBIDDEN,
    });
    const outcomes = Promise.all([
      store.update({ title: 'A' }),
      store.update({ priority: 'high' }),
    ]);
    expect(store.issue()?.title).toBe('A');
    expect(await outcomes).toEqual([
      { ok: false, reason: 'forbidden' },
      { ok: false, reason: 'dropped' },
    ]);
    expect([
      store.issue()?.title,
      store.issue()?.priority,
      store.project()?.role,
      writes().length,
      server.calls.filter((call) => call.path === '/projects/FLT').length,
    ]).toEqual([fleetIssue().title, 'medium', 'Viewer', 1, 2]);
  });
  it.each([
    ['an edit', 'PATCH /issues/FLT-449', (store: IssueStore) => store.update({ title: 'A' })],
    [
      'a move',
      'POST /issues/FLT-449/transition',
      (store: IssueStore) => store.move(status('In progress').id, {}),
    ],
  ])(
    'answers %s refused with 403 forbidden with the project read again',
    async (_, route, send) => {
      const { store, writes } = await setup({
        'GET /projects/FLT': [ok(FLEET), ok({ ...FLEET, role: 'Viewer' })],
        [route]: FORBIDDEN,
      });
      expect(await send(store)).toEqual({ ok: false, reason: 'forbidden' });
      expect([store.issue(), store.project()?.role, writes().length]).toEqual([
        fleetIssue(),
        'Viewer',
        1,
      ]);
    },
  );
  it('answers forbidden and keeps the project it had when reading it again failed', async () => {
    const { store } = await setup({
      'GET /projects/FLT': [ok(FLEET), { status: 500, body: '' }],
      'PATCH /issues/FLT-449': FORBIDDEN,
    });
    expect(await store.update({ title: 'A' })).toEqual({ ok: false, reason: 'forbidden' });
    expect([store.issue()?.title, store.project()?.role]).toEqual([fleetIssue().title, 'Admin']);
  });
  it("applies a change at once and keeps the server's answer", async () => {
    const answer = fleetIssue({
      version: 4,
      title: 'Sign-in loop on tablets',
      updatedAt: '2026-11-20T08:00:00.000Z',
    });
    const { store, writes } = await setup({ 'PATCH /issues/FLT-449': ok(answer) });
    const saving = store.update({
      title: 'Sign-in loop on tablets',
      assigneeId: PEOPLE[1]?.id ?? null,
    });
    expect([store.issue()?.title, store.issue()?.assignee?.name]).toEqual([
      'Sign-in loop on tablets',
      'Piotr',
    ]);
    expect(await saving).toEqual({ ok: true });
    expect(store.issue()).toEqual(answer);
    expect(writes()).toEqual([
      {
        method: 'PATCH',
        path: '/issues/FLT-449',
        body: { version: 3, title: 'Sign-in loop on tablets', assigneeId: PEOPLE[1]?.id },
      },
    ]);
  });
  it('sends one change after another, each with the version the one before got back', async () => {
    const { store, writes } = await setup({
      'PATCH /issues/FLT-449': [
        ok(fleetIssue({ version: 4, title: 'A' })),
        ok(fleetIssue({ version: 5, title: 'A', priority: 'high' })),
      ],
    });
    expect(
      await Promise.all([store.update({ title: 'A' }), store.update({ priority: 'high' })]),
    ).toEqual([{ ok: true }, { ok: true }]);
    expect(writes().map((call) => (call.body as { version: number }).version)).toEqual([3, 4]);
    expect(store.issue()).toMatchObject({ version: 5, title: 'A', priority: 'high' });
  });
  it('moves at once, with the resolution and the note', async () => {
    const closed = status('Closed');
    const { store, writes } = await setup({
      'POST /issues/FLT-449/transition': ok(
        fleetIssue({ version: 4, status: closed, resolution: 'Duplicate' }),
      ),
    });
    const moving = store.move(closed.id, { resolution: 'Duplicate', note: 'Same as FLT-450.' });
    expect([store.issue()?.status.name, store.issue()?.resolution]).toEqual([
      'Closed',
      'Duplicate',
    ]);
    expect(await moving).toEqual({ ok: true });
    expect(writes()).toEqual([
      {
        method: 'POST',
        path: '/issues/FLT-449/transition',
        body: {
          version: 3,
          toStatusId: closed.id,
          resolution: 'Duplicate',
          note: 'Same as FLT-450.',
        },
      },
    ]);
  });
  it('puts the old value back and says so when the change fails', async () => {
    const { store } = await setup({ 'PATCH /issues/FLT-449': 'offline' });
    expect(await store.update({ title: 'Lost' })).toEqual({ ok: false, reason: 'not_saved' });
    expect(store.issue()?.title).toBe('Sign-in loop with single sign-on');
  });
  it('answers not_saved and puts the confirmed issue back for any other refusal', async () => {
    const { store } = await setup({
      'PATCH /issues/FLT-449': refused(422, 'validation_failed', { fields: { title: 'too_big' } }),
    });
    expect(await store.update({ title: 'Lost' })).toEqual({ ok: false, reason: 'not_saved' });
    expect(store.issue()).toEqual(fleetIssue());
  });
  it('merges custom values into the issue shown before the answer, a cleared one taken out', async () => {
    const stored = fleetIssue({ customValues: { [DUE.id]: '2026-12-12', [ESTIMATE.id]: 6 } });
    let release = () => undefined as void;
    const { store } = await setup(
      {
        'GET /issues/FLT-449': ok(stored),
        'PATCH /issues/FLT-449': ok({ ...stored, version: 4 }),
      },
      new Promise<void>((resolve) => (release = resolve)),
    );
    const saving = store.update({ customValues: { [DUE.id]: '2026-12-19', [ESTIMATE.id]: null } });
    expect(store.issue()?.customValues).toEqual({ [DUE.id]: '2026-12-19' });
    release();
    await saving;
  });
  it('answers invalid with the custom fields the server refused, and puts the issue back', async () => {
    const { store } = await setup({
      'PATCH /issues/FLT-449': refused(422, 'validation_failed', {
        fields: { [`customValues.${CUSTOMER.id}`]: 'required' },
      }),
    });
    expect(await store.update({ customValues: { [CUSTOMER.id]: null } })).toEqual({
      ok: false,
      reason: 'invalid',
      fields: { [CUSTOMER.id]: 'required' },
    });
    expect(store.issue()).toEqual(fleetIssue());
  });
  it('reads the project and the issue again when a field is no longer set here', async () => {
    const { store, server } = await setup({
      'PATCH /issues/FLT-449': refused(422, 'validation_failed', {
        fields: { [`customValues.${DUE.id}`]: 'unknown' },
      }),
    });
    expect(await store.update({ customValues: { [DUE.id]: '2026-12-19' } })).toEqual({
      ok: false,
      reason: 'invalid',
      fields: { [DUE.id]: 'unknown' },
    });
    expect(server.calls.filter((call) => call.path === '/projects/FLT')).toHaveLength(2);
    expect(store.issue()).toEqual(fresh);
  });
  it('answers archived after reading the project again when the project was archived meanwhile', async () => {
    const { store, server } = await setup({
      'PATCH /issues/FLT-449': refused(409, 'project_archived'),
    });
    expect(await store.update({ title: 'Mine' })).toEqual({ ok: false, reason: 'archived' });
    expect(server.calls.filter((call) => call.path === '/projects/FLT')).toHaveLength(2);
    expect(store.issue()).toEqual(fleetIssue());
  });
  it('answers conflict after reading the issue again', async () => {
    const { store, server } = await setup({ 'PATCH /issues/FLT-449': CONFLICT });
    expect(await store.update({ title: 'Mine' })).toEqual({ ok: false, reason: 'conflict' });
    expect(store.issue()).toEqual(fresh);
    expect(server.calls.filter((call) => call.path === '/issues/FLT-449/activity')).toHaveLength(2);
  });
  it('answers gone when the move is no longer allowed, after reading the issue again', async () => {
    const { store } = await setup({
      'POST /issues/FLT-449/transition': refused(422, 'transition_not_allowed'),
    });
    expect(await store.move(status('Done').id, {})).toEqual({ ok: false, reason: 'gone' });
    expect(store.issue()).toEqual(fresh);
  });
  it("answers not_saved when the conflict's re-read failed", async () => {
    const { store } = await setup({
      'GET /issues/FLT-449': [ok(fleetIssue()), 'offline'],
      'PATCH /issues/FLT-449': CONFLICT,
    });
    expect(await store.update({ title: 'Mine' })).toEqual({ ok: false, reason: 'not_saved' });
    expect(store.issue()).toEqual(fleetIssue());
  });
  it('reloads and says so when somebody else changed the issue first', async () => {
    const { store, server } = await setup({
      'POST /issues/FLT-449/transition': CONFLICT,
      'PATCH /issues/FLT-449': ok(fresh),
    });
    expect(
      await Promise.all([
        store.move(status('In progress').id, {}),
        store.update({ priority: 'low' }),
      ]),
    ).toEqual([
      { ok: false, reason: 'conflict' },
      { ok: false, reason: 'dropped' },
    ]);
    expect(store.issue()).toEqual(fresh);
    expect(server.calls.filter((call) => call.method === 'PATCH')).toEqual([]); // the waiting change was dropped
    expect(server.calls.filter((call) => call.path === '/issues/FLT-449/activity')).toHaveLength(2);
  });
  it('answers dropped for a change queued behind a failure, without sending it', async () => {
    const { store, writes } = await setup({ 'PATCH /issues/FLT-449': 'offline' });
    expect(
      await Promise.all([store.update({ title: 'Lost' }), store.update({ priority: 'low' })]),
    ).toEqual([
      { ok: false, reason: 'not_saved' },
      { ok: false, reason: 'dropped' },
    ]);
    expect(writes()).toHaveLength(1);
    expect(store.issue()).toEqual(fleetIssue());
  });
  it('answers dropped for an answer that arrives after another issue was opened', async () => {
    let release: () => void = () => undefined;
    const hold = new Promise<void>((resolve) => (release = resolve));
    const { store, held } = await setup({ 'PATCH /issues/FLT-449': CONFLICT }, hold);
    const saving = store.update({ title: 'Mine' });
    await vi.waitFor(() => expect(held()).toBe(1));
    const reload = store.load('FLT-449');
    release();
    await reload;
    expect(await saving).toEqual({ ok: false, reason: 'dropped' });
  });
  it('injects nothing from the UI', () => {
    TestBed.configureTestingModule({
      providers: [
        IssueStore,
        { provide: ApiClient, useValue: {} },
        {
          provide: ToastService,
          useFactory: () => {
            throw new Error('The store asked for the toast service.');
          },
        },
      ],
    });
    expect(TestBed.inject(IssueStore)).toBeInstanceOf(IssueStore);
  });

  describe('planning the issue', () => {
    const MOVED = {
      type: 'change',
      requestId: '019aa0c0-0000-7000-8000-000000000610',
      occurredAt: '2026-11-21T10:00:00.000Z',
      actor: PEOPLE[0],
      via: 'web',
      clientName: null,
      changes: [
        {
          kind: 'field_changed',
          field: 'sprint',
          oldId: null,
          newId: null,
          oldDisplay: null,
          newDisplay: 'Sprint 15',
        },
      ],
    };
    const placed = (sprint: { number: number; name: string } | null) =>
      ok({ issues: [{ key: 'FLT-449', sprint, parent: null }] });
    const planRoutes = (extra: Record<string, Reply | readonly Reply[]> = {}) => ({
      'GET /projects/FLT/sprints': ok(SPRINTS),
      'GET /issues/FLT-449/activity': [
        ok({ items: [], nextCursor: null }),
        ok({ items: [MOVED], nextCursor: null }),
      ],
      ...extra,
    });

    it("loads the project's sprints beside its detail, and none for a Viewer", async () => {
      const member = await setup({ 'GET /projects/FLT/sprints': ok(SPRINTS) });
      const memberSprints = member.store.sprints();
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      const viewer = await setup({
        'GET /projects/FLT': ok({ ...FLEET, role: 'Viewer' }),
        'GET /projects/FLT/sprints': ok(SPRINTS),
      });
      expect([
        memberSprints,
        member.store.state(),
        viewer.store.sprints(),
        viewer.server.calls.some((call) => call.path === '/projects/FLT/sprints'),
      ]).toEqual([SPRINTS, 'ready', null, false]);
    });

    it('keeps the page working without the sprints when they could not be read', async () => {
      const { store } = await setup({ 'GET /projects/FLT/sprints': { status: 500, body: '' } });
      expect([store.state(), store.sprints(), store.issue()?.key]).toEqual([
        'ready',
        null,
        'FLT-449',
      ]);
    });

    it('plans the issue into a sprint, hands the confirmed issue over and reads its history again', async () => {
      const { store, writes } = await setup(
        planRoutes({ 'POST /projects/FLT/order': placed({ number: 15, name: 'Sprint 15' }) }),
      );
      const handed: unknown[] = [];
      store.onConfirmed = (issue) => handed.push(issue.sprint);
      const planning = store.plan(15);
      // Shown at once, as every change of the page is.
      const shown = store.issue()?.sprint;
      expect([
        shown,
        await planning,
        store.issue()?.sprint,
        store.issue()?.version,
        writes(),
        store.activity(),
      ]).toEqual([
        { number: 15, name: 'Sprint 15' },
        { ok: true },
        { number: 15, name: 'Sprint 15' },
        fleetIssue().version, // a sprint change bumps no version (decision 19)
        [{ method: 'POST', path: '/projects/FLT/order', body: { keys: ['FLT-449'], sprint: 15 } }],
        [MOVED],
      ]);
      // The view's row takes the sprint the server confirmed (issue preview design, call 41).
      expect(handed).toEqual([{ number: 15, name: 'Sprint 15' }]);
    });

    it('sends the backlog as null and waits for the change before it', async () => {
      const { store, writes } = await setup(
        planRoutes({
          'GET /issues/FLT-449': ok(fleetIssue({ sprint: { number: 14, name: 'Sprint 14' } })),
          'PATCH /issues/FLT-449': ok(
            fleetIssue({ sprint: { number: 14, name: 'Sprint 14' }, priority: 'high', version: 4 }),
          ),
          'POST /projects/FLT/order': placed(null),
        }),
      );
      const outcomes = await Promise.all([store.update({ priority: 'high' }), store.plan(null)]);
      expect([
        outcomes,
        writes().map((call) => call.method),
        writes()[1]?.body,
        store.issue()?.sprint,
        store.issue()?.priority,
      ]).toEqual([
        [{ ok: true }, { ok: true }],
        ['PATCH', 'POST'],
        { keys: ['FLT-449'], sprint: null },
        null,
        'high',
      ]);
    });

    it('answers not_saved and keeps the issue for a refused plan', async () => {
      const { store } = await setup(
        planRoutes({ 'POST /projects/FLT/order': { status: 500, body: '' } }),
      );
      expect([await store.plan(15), store.issue()?.sprint, store.activity()]).toEqual([
        { ok: false, reason: 'not_saved' },
        null,
        [],
      ]);
    });

    it("carries the server's sentence when the project turned sprints off meanwhile, and reads the project again so the Sprint row goes (sprints switch review M3)", async () => {
      const said = 'Fleet does not use sprints. A project Admin turns them on in Settings.';
      const { store, server } = await setup(
        planRoutes({
          'GET /projects/FLT': [ok(FLEET), ok({ ...FLEET, sprints: false })],
          'POST /projects/FLT/order': refused(409, 'sprints_off', { message: said }),
          'GET /issues/FLT-449': [ok(fleetIssue()), ok(fresh)],
        }),
      );
      const read = (path: string) => server.calls.filter((call) => call.path === path).length;
      expect([
        await store.plan(15),
        store.project()?.sprints,
        read('/projects/FLT'),
        read('/projects/FLT/sprints'),
      ]).toEqual([{ ok: false, reason: 'gone', said }, false, 2, 1]);
    });

    it.each([
      [refused(422, 'validation_failed', { fields: { keys: 'done' } }), 'gone'],
      [refused(409, 'sprint_ended'), 'gone'],
      [FORBIDDEN, 'forbidden'],
      [refused(409, 'project_archived'), 'archived'],
    ] as const)(
      'reads the issue and its sprints again after a plan refused with %o',
      async (reply, reason) => {
        const { store, server } = await setup(
          planRoutes({
            'POST /projects/FLT/order': reply,
            'GET /issues/FLT-449': [ok(fleetIssue()), ok(fresh)],
            'GET /projects/FLT/sprints': [ok(SPRINTS), ok({ ...SPRINTS, sprints: [] })],
          }),
        );
        const read = (path: string) => server.calls.filter((call) => call.path === path).length;
        expect([
          await store.plan(15),
          store.issue()?.title,
          store.sprints()?.sprints.length,
          read('/projects/FLT'),
        ]).toEqual([
          { ok: false, reason },
          fresh.title,
          0,
          reason === 'forbidden' || reason === 'archived' ? 2 : 1,
        ]);
      },
    );
  });

  describe('the parent (epics design, "The web: the Parent row")', () => {
    const MOVE = '019aa0c0-0000-7000-8000-000000000611';
    const PUT_IN = {
      type: 'change',
      requestId: MOVE,
      occurredAt: '2026-11-26T10:00:00.000Z',
      actor: PEOPLE[0],
      via: 'web',
      clientName: null,
      changes: [
        {
          kind: 'field_changed',
          field: 'parent',
          oldId: null,
          newId: '019aa0c0-0000-7000-8000-000000000180',
          oldDisplay: null,
          newDisplay: 'FLT-180',
          newEpic: OFFLINE,
        },
      ],
    };
    const placed = (parent: typeof OFFLINE | null, move: string | null = MOVE) =>
      ok({ issues: [{ key: 'FLT-449', sprint: null, parent }], move });
    const routes = (extra: Record<string, Reply | readonly Reply[]> = {}) => ({
      'GET /projects/FLT/sprints': ok(SPRINTS),
      'GET /projects/FLT/epics?limit=100': ok(EPICS),
      'GET /issues/FLT-449/activity': [
        ok({ items: [], nextCursor: null }),
        ok({ items: [PUT_IN], nextCursor: null }),
        ok({ items: [], nextCursor: null }),
      ],
      ...extra,
    });

    it("reads the project's epics after the page for a person who may change a standard issue, and for no one else", async () => {
      const member = await setup(routes());
      const memberEpics = member.store.epicChoices.epics();
      const asked = (calls: { path: string }[]) =>
        calls.some((call) => call.path === '/projects/FLT/epics?limit=100');
      const memberAsked = asked(member.server.calls);
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      const viewer = await setup(routes({ 'GET /projects/FLT': ok({ ...FLEET, role: 'Viewer' }) }));
      const viewerAsked = asked(viewer.server.calls);
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      const epic = await setup(
        routes({ 'GET /issues/FLT-449': ok(fleetIssue({ type: type('Epic') })) }),
      );
      expect([
        memberEpics?.map((each) => each.key),
        memberAsked,
        viewerAsked,
        asked(epic.server.calls),
      ]).toEqual([['FLT-180', 'FLT-212'], true, false, false]);
    });

    it('puts the issue in an epic: shown at once, sent through the order with the parent alone, the history read again, the move answered', async () => {
      const { store, writes } = await setup(
        routes({ 'POST /projects/FLT/order': placed(OFFLINE) }),
      );
      const setting = store.setParent('FLT-180');
      const shown = store.issue()?.parent;
      expect([
        shown,
        await setting,
        store.issue()?.parent,
        store.issue()?.version,
        writes(),
        store.activity(),
      ]).toEqual([
        OFFLINE,
        { ok: true, move: MOVE },
        OFFLINE,
        fleetIssue().version,
        [
          {
            method: 'POST',
            path: '/projects/FLT/order',
            body: { keys: ['FLT-449'], parent: 'FLT-180' },
          },
        ],
        [PUT_IN],
      ]);
    });

    it('answers no move when the order wrote nothing', async () => {
      const { store } = await setup(routes({ 'POST /projects/FLT/order': placed(OFFLINE, null) }));
      expect(await store.setParent('FLT-180')).toEqual({ ok: true });
    });

    it.each(['unknown', 'not_epic'])(
      'names the epic that is gone when the parent is refused as %s, and reads the issue and the epics again',
      async (code) => {
        const { store, server } = await setup(
          routes({
            'POST /projects/FLT/order': refused(422, 'validation_failed', {
              fields: { parent: code },
            }),
          }),
        );
        const epicReads = () =>
          server.calls.filter((call) => call.path === '/projects/FLT/epics?limit=100').length;
        const before = epicReads();
        expect([await store.setParent('FLT-180'), store.issue()?.title, epicReads()]).toEqual([
          { ok: false, reason: 'gone', epic: 'FLT-180' },
          fresh.title,
          before + 1,
        ]);
      },
    );

    it.each([
      [refused(422, 'validation_failed', { fields: { keys: 'epic' } }), 'gone'],
      [FORBIDDEN, 'forbidden'],
      [refused(409, 'project_archived'), 'archived'],
    ] as const)('reads the issue again after a parent refused with %o', async (reply, reason) => {
      const { store } = await setup(routes({ 'POST /projects/FLT/order': reply }));
      expect([await store.setParent('FLT-180'), store.issue()?.title]).toEqual([
        { ok: false, reason },
        fresh.title,
      ]);
    });

    it('undoes the move it wrote, after it, and shows the parent the server put back', async () => {
      const { store, writes } = await setup(
        routes({
          'GET /issues/FLT-449': ok(fleetIssue({ parent: HANDOVER })),
          'POST /projects/FLT/order': placed(OFFLINE),
          'POST /projects/FLT/undo': ok({
            key: 'FLT-449',
            status: status('To do'),
            resolution: null,
            lastChange: null,
            sprint: null,
            parent: HANDOVER,
            version: 3,
          }),
        }),
      );
      const written = store.setParent('FLT-180');
      const undoing = store.undoParent(written, HANDOVER);
      // Back at once, as the board's Undo shows a card back.
      const shown = store.issue()?.parent;
      expect([shown, await undoing, store.issue()?.parent, writes().map((w) => w.body)]).toEqual([
        HANDOVER,
        { ok: true },
        HANDOVER,
        [
          { keys: ['FLT-449'], parent: 'FLT-180' },
          { key: 'FLT-449', move: MOVE },
        ],
      ]);
    });

    it("says why an Undo was refused, with the server's sentence for an epic that is gone, and reads the issue again", async () => {
      const { store } = await setup(
        routes({
          'POST /projects/FLT/order': placed(null),
          'POST /projects/FLT/undo': {
            status: 409,
            body: {
              statusCode: 409,
              code: 'epic_gone',
              message: 'FLT-180 was deleted or is no longer an epic.',
            },
          },
        }),
      );
      const outcome = await store.undoParent(store.setParent(null), null);
      expect([outcome, store.issue()?.title]).toEqual([
        {
          ok: false,
          reason: 'epic_gone',
          epic: 'FLT-180 was deleted or is no longer an epic.',
        },
        fresh.title,
      ]);
    });
  });

  describe('the stream of comments and changes', () => {
    const at = (n: number) => new Date(Date.UTC(2026, 10, 24, 10, 0) - n * 60_000).toISOString();
    /** A change `n` minutes before 10:00 on 24 Nov, by Anna over the web. */
    const change = (n: number): ActivityItem => ({
      type: 'change',
      requestId: `019aa0c0-0000-7000-8000-${String(800000 + n).padStart(12, '0')}`,
      occurredAt: at(n),
      actor: PEOPLE[0] ?? null,
      via: 'web',
      clientName: null,
      changes: [
        {
          kind: 'field_changed',
          field: 'priority',
          oldId: null,
          newId: null,
          oldDisplay: 'low',
          newDisplay: 'high',
        },
      ],
    });
    /** A comment `n` minutes before 10:00 on 24 Nov, by Piotr. */
    const comment = (n: number): Extract<ActivityItem, { type: 'comment' }> => ({
      type: 'comment',
      id: `019aa0c0-0000-7000-8000-${String(900000 + n).padStart(12, '0')}`,
      issueKey: 'FLT-449',
      author: PEOPLE[1] ?? PEOPLE[0]!,
      occurredAt: at(n),
      via: 'web',
      clientName: null,
      body: `Checked depot ${n}.`,
      version: 1,
      editedAt: null,
      deleted: null,
      health: null,
    });
    const page = (items: ActivityItem[], nextCursor: string | null = null) =>
      ok({ items, nextCursor });
    const BASE = '/issues/FLT-449/activity';
    const paths = (server: { calls: { path: string }[] }) =>
      server.calls.map((call) => call.path).filter((path) => path.startsWith(BASE));
    /** A promise the spec settles by hand, to hold one answer while another arrives. */
    const later = () => {
      let release: () => void = () => undefined;
      const promise = new Promise<void>((resolve) => (release = resolve));
      return { promise, release };
    };
    it('never keeps the text of a deleted comment, even one a forged answer sent', async () => {
      const forged = {
        ...comment(1),
        body: 'SECRET-MARKER',
        deleted: { at: at(0), by: PEOPLE[0]!, via: 'web' as const, clientName: null },
      };
      const { store } = await setup({
        [`GET ${BASE}`]: page([forged], 'c1'),
        [`GET ${BASE}?cursor=c1`]: page([{ ...forged, id: comment(2).id }]),
      });
      await store.moreActivity();
      expect([
        store.activity().length,
        JSON.stringify(store.activity()).includes('SECRET-MARKER'),
      ]).toEqual([2, false]);
    });

    /** Holds the GETs whose path is `path` until `gate` settles. */
    const holdGet = (server: { fetch: typeof fetch }, path: string, gate: Promise<void>) => {
      // Later GETs of this path wait for the gate; every other call goes to the spec's server as before.
      vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
        if (String(input) === `/api/v1${path}`) await gate;
        return server.fetch(input, init);
      });
    };
    it.each([
      ['everything', BASE],
      ['comments', `${BASE}?show=comments`],
      ['changes', `${BASE}?show=changes`],
    ] as const)('reads the first page under %s at %s', async (show, path) => {
      const items = show === 'changes' ? [change(1)] : [comment(1)];
      const { store, server } = await setup(
        { [`GET ${path}`]: page(items, 'c1') },
        undefined,
        show,
      );
      expect([paths(server), store.show(), store.activity(), store.activityCursor()]).toEqual([
        [path],
        show,
        items,
        'c1',
      ]);
    });

    it.each([
      ['everything', `${BASE}?cursor=c%2B1`],
      ['comments', `${BASE}?show=comments&cursor=c%2B1`],
      ['changes', `${BASE}?show=changes&cursor=c%2B1`],
    ] as const)('appends Show earlier under %s from %s', async (show, path) => {
      const first = `GET ${BASE}${show === 'everything' ? '' : `?show=${show}`}`;
      const { store, server } = await setup(
        { [first]: page([comment(1)], 'c+1'), [`GET ${path}`]: page([change(2)]) },
        undefined,
        show,
      );
      expect([await store.moreActivity(), store.activity(), store.activityCursor()]).toEqual([
        true,
        [comment(1), change(2)],
        null,
      ]);
      expect(paths(server)).toContain(path);
    });

    it('answers false and keeps the list when Show earlier fails, and null when there is nothing more', async () => {
      const { store } = await setup({
        [`GET ${BASE}`]: page([comment(1)], 'c1'),
        [`GET ${BASE}?cursor=c1`]: { status: 500, body: '' },
      });
      expect([await store.moreActivity(), store.activity(), store.activityCursor()]).toEqual([
        false,
        [comment(1)],
        'c1',
      ]);
      store.activityCursor.set(null);
      expect(await store.moreActivity()).toBeNull();
    });

    it('drops a Show earlier answer that crossed a reload', async () => {
      const gate = later();
      const routes = {
        [`GET ${BASE}`]: [page([comment(1)], 'c1'), page([change(0), comment(1)], 'c1')],
        [`GET ${BASE}?cursor=c1`]: page([change(2)]),
        'PATCH /issues/FLT-449': ok(fresh),
      };
      const { store, server } = await setup(routes);
      holdGet(server, `${BASE}?cursor=c1`, gate.promise);
      const more = store.moreActivity();
      await store.update({ title: 'Mine' });
      gate.release();
      expect(await more).toBeNull();
      expect([store.activity(), store.activityCursor()]).toEqual([[change(0), comment(1)], 'c1']);
    });

    it('drops a Show earlier answer that crossed a filter change', async () => {
      const gate = later();
      const routes = {
        [`GET ${BASE}`]: page([comment(1)], 'c1'),
        [`GET ${BASE}?cursor=c1`]: page([change(2)]),
        [`GET ${BASE}?show=changes`]: page([change(2)]),
      };
      const { store, server } = await setup(routes);
      holdGet(server, `${BASE}?cursor=c1`, gate.promise);
      const more = store.moreActivity();
      expect(await store.showActivity('changes')).toBe(true);
      gate.release();
      expect(await more).toBeNull();
      expect([store.show(), store.activity(), store.activityCursor()]).toEqual([
        'changes',
        [change(2)],
        null,
      ]);
    });

    it('keeps the loaded earlier page and its cursor when a reload overlaps them', async () => {
      const { store } = await setup({
        [`GET ${BASE}`]: [
          page([comment(1), change(2)], 'c2'),
          page([comment(0), comment(1)], 'c1'),
        ],
        [`GET ${BASE}?cursor=c2`]: page([change(3), change(4)], 'c4'),
        'PATCH /issues/FLT-449': ok(fresh),
      });
      await store.moreActivity();
      await store.update({ title: 'Mine' });
      // The new first page reaches the 1 loaded: the entries from the top down to it are replaced, the rest and the cursor stay.
      expect([store.activity(), store.activityCursor()]).toEqual([
        [comment(0), comment(1), change(2), change(3), change(4)],
        'c4',
      ]);
    });

    it('replaces the list and its cursor when a reload does not overlap them', async () => {
      const { store } = await setup({
        [`GET ${BASE}`]: [page([comment(5), change(6)], 'c6'), page([comment(0), change(1)], 'c1')],
        [`GET ${BASE}?cursor=c6`]: page([change(7)], 'c7'),
        'PATCH /issues/FLT-449': ok(fresh),
      });
      await store.moreActivity();
      await store.update({ title: 'Mine' });
      expect([store.activity(), store.activityCursor()]).toEqual([[comment(0), change(1)], 'c1']);
    });

    describe('a reload while an edit is open (plan Task 3.8)', () => {
      /** The list loaded with Show earlier: a first page, then a later page holding comment 7, which is being edited. */
      async function editingLater(through: Reply) {
        const routes = {
          [`GET ${BASE}`]: [
            page([comment(5), change(6)], 'c6'),
            page([comment(0), change(1)], 'c1'),
          ],
          [`GET ${BASE}?cursor=c6`]: page([comment(7)], 'c7'),
          [`GET ${BASE}?through=${comment(7).id}`]: through,
          'PATCH /issues/FLT-449': ok(fresh),
        };
        const made = await setup(routes);
        await made.store.moreActivity();
        made.store.holdComment(comment(7).id);
        await made.store.update({ title: 'Mine' });
        return made;
      }

      it('reads through the edited comment when the new first page does not reach it, so its row stays', async () => {
        const { store, server } = await editingLater(
          page([comment(0), change(1), comment(5), change(6), comment(7)], 'c8'),
        );
        expect([
          paths(server).at(-1),
          store.activity(),
          store.activityCursor(),
          store.lostHeld(),
        ]).toEqual([
          `${BASE}?through=${comment(7).id}`,
          [comment(0), change(1), comment(5), change(6), comment(7)],
          'c8',
          0,
        ]);
      });

      it('keeps the edited row, marked gone, under the new first page when the read through it answers 404', async () => {
        const { store } = await editingLater(refused(404, 'comment_not_found'));
        expect([store.activity(), store.activityCursor(), store.lostHeld()]).toEqual([
          [comment(0), change(1), { ...comment(7), body: '', gone: true }],
          'c1',
          1,
        ]);
      });

      it('leaves the list as it was, and says nothing, when the read through it fails', async () => {
        const { store } = await editingLater({ status: 500, body: '' });
        expect([store.activity(), store.activityCursor(), store.lostHeld()]).toEqual([
          [comment(5), change(6), comment(7)],
          'c7',
          0,
        ]);
      });

      it('keeps the edited row when another filter takes the list, and lists it once when its page comes', async () => {
        const { store } = await setup({
          [`GET ${BASE}`]: page([change(1), comment(2)]),
          [`GET ${BASE}?show=changes`]: page([change(1)], 'c1'),
          [`GET ${BASE}?show=changes&cursor=c1`]: page([comment(2), change(3)]),
        });
        store.holdComment(comment(2).id);
        await store.showActivity('changes');
        const switched = store.activity();
        await store.moreActivity();
        expect([switched, store.activity()]).toEqual([
          [change(1), comment(2)],
          [change(1), comment(2), change(3)],
        ]);
      });

      it('lets the kept row go under Changes once the edit closes, since Changes holds no comment', async () => {
        const { store } = await setup({
          [`GET ${BASE}`]: page([change(1), comment(2)]),
          [`GET ${BASE}?show=changes`]: page([change(1)]),
        });
        store.holdComment(comment(2).id);
        await store.showActivity('changes');
        store.holdComment(null);
        expect(store.activity()).toEqual([change(1)]);
      });
    });

    it('takes the new first page and its cursor when only the first page was loaded, so Show earlier then repeats nothing', async () => {
      const { store } = await setup({
        [`GET ${BASE}`]: [
          page([comment(1), change(2)], 'c2'),
          page([comment(0), comment(1)], 'c1'),
        ],
        [`GET ${BASE}?cursor=c1`]: page([change(2), change(3)]),
        'PATCH /issues/FLT-449': ok(fresh),
      });
      await store.update({ title: 'Mine' });
      expect([store.activity(), store.activityCursor()]).toEqual([[comment(0), comment(1)], 'c1']);
      await store.moreActivity();
      expect(store.activity()).toEqual([comment(0), comment(1), change(2), change(3)]);
    });

    it('drops a reload that crossed a filter change, so the list never mixes two filters', async () => {
      const gate = later();
      const routes = {
        [`GET ${BASE}`]: [page([change(1), comment(2)], 'c2'), page([change(0), change(1)], 'c1')],
        [`GET ${BASE}?show=comments`]: page([comment(2)]),
        'PATCH /issues/FLT-449': ok(fresh),
      };
      const { store, server } = await setup(routes);
      holdGet(server, BASE, gate.promise);
      const saving = store.update({ title: 'Mine' });
      await vi.waitFor(() => expect(store.issue()?.title).toBe(fresh.title));
      expect(await store.showActivity('comments')).toBe(true);
      gate.release();
      await saving;
      expect([store.show(), store.activity(), store.activityCursor()]).toEqual([
        'comments',
        [comment(2)],
        null,
      ]);
    });

    it('lets the last of two quick filter changes win', async () => {
      const gate = later();
      const routes = {
        [`GET ${BASE}`]: page([change(1), comment(2)]),
        [`GET ${BASE}?show=comments`]: page([comment(2)]),
        [`GET ${BASE}?show=changes`]: page([change(1)]),
      };
      const { store, server } = await setup(routes);
      holdGet(server, `${BASE}?show=comments`, gate.promise);
      const first = store.showActivity('comments');
      expect(await store.showActivity('changes')).toBe(true);
      gate.release();
      expect(await first).toBeNull();
      expect([store.show(), store.activity()]).toEqual(['changes', [change(1)]]);
    });

    it('shows the new filter at once, keeps the old list until the answer, and goes back when the read fails', async () => {
      const gate = later();
      const routes = {
        [`GET ${BASE}`]: page([change(1), comment(2)], 'c2'),
        [`GET ${BASE}?show=comments`]: { status: 500, body: '' },
      };
      const { store, server } = await setup(routes);
      holdGet(server, `${BASE}?show=comments`, gate.promise);
      const showing = store.showActivity('comments');
      const meanwhile = [store.show(), store.activity(), store.activityCursor()];
      gate.release();
      expect([
        meanwhile,
        await showing,
        store.show(),
        store.activity(),
        store.activityCursor(),
      ]).toEqual([
        ['comments', [change(1), comment(2)], 'c2'],
        false,
        'everything',
        [change(1), comment(2)],
        'c2',
      ]);
    });

    it('reads a link to a comment through it, without show, and shows Everything', async () => {
      const id = comment(3).id;
      const { store, server } = await setup(
        {
          [`GET ${BASE}?show=comments`]: page([comment(1)], 'c1'),
          [`GET ${BASE}?through=${id}`]: page([comment(1), change(2), comment(3)], 'c3'),
          [`GET ${BASE}?cursor=c3`]: page([change(4)]),
        },
        undefined,
        'comments',
      );
      expect([
        await store.activityThrough(id),
        store.show(),
        store.activity(),
        store.activityCursor(),
      ]).toEqual(['loaded', 'everything', [comment(1), change(2), comment(3)], 'c3']);
      // Show earlier goes on from there under Everything.
      expect([await store.moreActivity(), store.activity().length]).toEqual([true, 4]);
      expect(paths(server)).toEqual([
        `${BASE}?show=comments`,
        `${BASE}?through=${id}`,
        `${BASE}?cursor=c3`,
      ]);
    });

    it('answers further and shows the newest 500 when the comment is further back', async () => {
      const items = Array.from({ length: 500 }, (_, n) => change(n));
      const { store } = await setup({
        [`GET ${BASE}?through=x`]: page(items, 'c500'),
      });
      expect([await store.activityThrough('x'), store.show(), store.activity().length]).toEqual([
        'further',
        'everything',
        500,
      ]);
    });

    it.each([
      ['missing', refused(404, 'comment_not_found')],
      ['failed', refused(404, 'issue_not_found')],
      ['failed', { status: 500, body: '' }],
      ['failed', 'offline'],
    ] as const)(
      'answers %s for %o and keeps the list, its cursor and the filter',
      async (outcome, reply) => {
        const { store } = await setup(
          {
            [`GET ${BASE}?show=comments`]: page([comment(1)], 'c1'),
            [`GET ${BASE}?through=x`]: reply,
          },
          undefined,
          'comments',
        );
        expect([
          await store.activityThrough('x'),
          store.show(),
          store.activity(),
          store.activityCursor(),
        ]).toEqual([outcome, 'comments', [comment(1)], 'c1']);
      },
    );

    it('reads the stream again under the filter after a description save', async () => {
      const { store, server } = await setup(
        {
          [`GET ${BASE}?show=changes`]: [page([change(1)]), page([change(0), change(1)])],
          'PATCH /issues/FLT-449': ok(fresh),
        },
        undefined,
        'changes',
      );
      await store.update({ description: 'Seen on the night shift.' });
      expect([paths(server), store.activity()]).toEqual([
        [`${BASE}?show=changes`, `${BASE}?show=changes`],
        [change(0), change(1)],
      ]);
    });

    describe('the comment calls', () => {
      const MARK = 'SECRET-MARKER';
      /** A comment `n` minutes before 10:00 by Anna, its body holding the marker. */
      const mine = (n: number, extra: Partial<Comment> = {}): Comment => ({
        id: comment(n).id,
        issueKey: 'FLT-449',
        author: PEOPLE[0]!,
        occurredAt: at(n),
        via: 'web',
        clientName: null,
        body: `${MARK} ${n}`,
        version: 1,
        editedAt: null,
        deleted: null,
        health: null,
        ...extra,
      });
      const item = (each: Comment): ActivityItem => ({ ...each, type: 'comment' });
      const deletedForm = (each: Comment): Comment => ({
        ...each,
        body: '',
        deleted: { at: at(-5), by: PEOPLE[0]!, via: 'web', clientName: null },
      });
      const C = mine(2);
      const ADD = 'POST /issues/FLT-449/comments';
      const ONE = `/comments/${C.id}`;
      const holds = (store: IssueStore) => JSON.stringify(store.activity()).includes(MARK);
      const listed = (store: IssueStore) =>
        store
          .activity()
          .map((each) =>
            each.type === 'comment'
              ? `${each.id === C.id ? 'C' : each.id} ${each.deleted ? 'deleted' : 'gone' in each ? 'gone' : each.body}`
              : 'change',
          );
      /** The stream holds a change and C under the filter `show`. */
      const withC = (
        routes: Record<string, Reply | readonly Reply[]>,
        show: ActivityShow = 'everything',
      ) => {
        const items =
          show === 'changes' ? [change(1)] : show === 'comments' ? [item(C)] : [change(1), item(C)];
        const path = show === 'everything' ? BASE : `${BASE}?show=${show}`;
        return setup({ [`GET ${path}`]: page(items), ...routes }, undefined, show, ANNA);
      };

      it.each([
        [refused(409, 'id_conflict'), 'id_conflict'],
        [refused(404, 'issue_not_found'), 'gone'],
        [FORBIDDEN, 'forbidden'],
        [refused(409, 'project_archived'), 'archived'],
        [
          { status: 413, body: { statusCode: 413, code: 'payload_too_large', message: 'x' } },
          'too_large',
        ],
        [{ status: 413, body: '' }, 'too_large'],
        [refused(422, 'validation_failed'), 'not_saved'],
        // A reply to a request that stopped taking them has words of its own (review minor 3).
        [refused(422, 'not_a_request'), 'not_a_request'],
        [{ status: 500, body: '' }, 'not_saved'],
        ['offline', 'not_saved'],
      ] as const)(
        'answers an add refused with %o as %s, leaving the list',
        async (reply, reason) => {
          const { store } = await withC({ [ADD]: reply });
          const before = store.activity();
          expect([await store.addComment('Mine', 'x'), store.activity()]).toEqual([
            { ok: false, reason },
            before,
          ]);
        },
      );

      it.each([
        [refused(409, 'version_conflict', { version: 3 }), 'conflict'],
        [refused(409, 'comment_deleted'), 'deleted'],
        [refused(404, 'comment_not_found'), 'gone'],
        [refused(404, 'issue_not_found'), 'gone'],
        [FORBIDDEN, 'forbidden'],
        [refused(409, 'project_archived'), 'archived'],
        [{ status: 413, body: '' }, 'too_large'],
        [{ status: 500, body: '' }, 'not_saved'],
        ['offline', 'not_saved'],
      ] as const)('answers an edit refused with %o as %s', async (reply, reason) => {
        const { store } = await withC({ [`PATCH ${ONE}`]: reply });
        expect(await store.editComment(C.id, 'Mine', 1)).toEqual({ ok: false, reason });
      });

      it.each([
        [refused(404, 'comment_not_found'), 'gone'],
        [refused(404, 'issue_not_found'), 'gone'],
        [FORBIDDEN, 'forbidden'],
        [refused(409, 'project_archived'), 'archived'],
        [{ status: 500, body: '' }, 'not_saved'],
        ['offline', 'not_saved'],
      ] as const)('answers a delete refused with %o as %s', async (reply, reason) => {
        const { store } = await withC({ [`DELETE ${ONE}`]: reply });
        expect(await store.deleteComment(C.id)).toEqual({ ok: false, reason });
      });

      it.each(['everything', 'comments', 'changes'] as const)(
        'adds under %s: first where the filter shows comments, sent with its id',
        async (show) => {
          const added = mine(0, { id: '019aa0c0-0000-7000-8000-000000000777', body: 'Fresh' });
          const { store, writes } = await withC({ [ADD]: { status: 201, body: added } }, show);
          const before = store.activity();
          expect(await store.addComment('Fresh', added.id)).toEqual({ ok: true, comment: added });
          expect([
            store.activity(),
            writes().map((call) => [call.method, call.path, call.body]),
          ]).toEqual([
            show === 'changes' ? before : [item(added), ...before],
            [['POST', '/issues/FLT-449/comments', { id: added.id, body: 'Fresh' }]],
          ]);
        },
      );

      describe('inside a live read on its way (live-minors review)', () => {
        const added = mine(0, { id: '019aa0c0-0000-7000-8000-000000000778', body: 'Fresh' });
        const edited = { ...C, body: 'Edited', version: 2, editedAt: at(-1) };
        const commentWrites = [
          [
            'an add',
            { [ADD]: { status: 201, body: added } },
            (store: IssueStore) => store.addComment('Fresh', added.id),
          ],
          [
            'an edit',
            { [`PATCH ${ONE}`]: ok(edited) },
            (store: IssueStore) => store.editComment(C.id, 'Edited', 1),
          ],
          [
            'a delete',
            { [`DELETE ${ONE}`]: { status: 204 } },
            (store: IssueStore) => store.deleteComment(C.id),
          ],
        ] as const;
        it.each(commentWrites)(
          'keeps %s that began and ended while a quiet read again held its Activity page, which left before it (review P2)',
          async (_, routes, write) => {
            const { store, server } = await withC(routes);
            let open = () => undefined as void;
            const gate = new Promise<void>((resolve) => (open = resolve));
            let asked = false;
            vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
              if ((init?.method ?? 'GET') === 'GET' && String(input).endsWith(BASE)) {
                asked = true;
                await gate;
              }
              return server.fetch(input, init);
            });
            const reading = store.load('FLT-449', true);
            await vi.waitFor(() => expect(asked).toBe(true));
            expect((await write(store)).ok).toBe(true);
            const after = listed(store);
            open();
            await reading;
            expect(listed(store)).toEqual(after);
          },
        );
        it.each(commentWrites)(
          'keeps %s that began and ended while the read was held: its Activity page left before it',
          async (_, routes, write) => {
            const { store, server } = await withC(routes);
            let open = () => undefined as void;
            const gate = new Promise<void>((resolve) => (open = resolve));
            vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
              if ((init?.method ?? 'GET') === 'GET' && String(input).endsWith('/issues/FLT-449'))
                await gate;
              return server.fetch(input, init);
            });
            const live = store.live();
            await new Promise((resolve) => setTimeout(resolve, 20));
            expect((await write(store)).ok).toBe(true);
            const after = listed(store);
            open();
            await live;
            expect(listed(store)).toEqual(after);
          },
        );
      });

      it('takes a repeat answered 200 as success and replaces the comment the list already holds', async () => {
        const stored = { ...C, body: 'As stored' };
        const { store } = await withC({ [ADD]: ok(stored) });
        expect(await store.addComment('As stored', C.id)).toEqual({ ok: true, comment: stored });
        expect(store.activity()).toEqual([change(1), item(stored)]);
      });

      it.each(['everything', 'comments'] as const)(
        'replaces an edited comment by its id under %s',
        async (show) => {
          const edited = { ...C, body: 'Edited', version: 2, editedAt: at(-1) };
          const { store, writes } = await withC({ [`PATCH ${ONE}`]: ok(edited) }, show);
          expect(await store.editComment(C.id, 'Edited', 1)).toEqual({
            ok: true,
            comment: edited,
          });
          expect([store.activity().at(-1), writes()[0]?.body]).toEqual([
            item(edited),
            { body: 'Edited', version: 1 },
          ]);
        },
      );

      it.each([
        ['everything', ['change', 'C deleted']],
        ['comments', []],
      ] as const)(
        'shows a deleted comment as its line under %s, or takes it away, with no body left',
        async (show, after) => {
          const { store } = await withC({ [`DELETE ${ONE}`]: { status: 204 } }, show);
          expect(await store.deleteComment(C.id)).toEqual({ ok: true, comment: null });
          expect([listed(store), holds(store)]).toEqual([after, false]);
          const gone = store.activity().find((each) => each.type === 'comment');
          if (gone?.type === 'comment')
            expect(gone.deleted).toEqual({
              at: expect.any(String),
              by: { id: ANNA.user.id, name: 'Anna K.', image: null },
              via: 'web',
              clientName: null,
            });
        },
      );

      it.each([
        ['the read works', ok(deletedForm(C)), ['change', 'C deleted']],
        ['the read fails', 'offline', ['change']],
      ] as const)(
        'puts the deleted form in place after an edit answered comment_deleted, when %s',
        async (_, read, after) => {
          const { store } = await withC({
            [`PATCH ${ONE}`]: refused(409, 'comment_deleted'),
            [`GET ${ONE}`]: read,
          });
          expect(await store.editComment(C.id, 'Mine', 1)).toEqual({
            ok: false,
            reason: 'deleted',
          });
          expect([listed(store), holds(store)]).toEqual([after, false]);
        },
      );

      it('takes a comment away after an edit or a delete answered gone, with no body left', async () => {
        const edit = await withC({ [`PATCH ${ONE}`]: refused(404, 'comment_not_found') });
        await edit.store.editComment(C.id, 'Mine', 1);
        expect([listed(edit.store), holds(edit.store)]).toEqual([['change'], false]);
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
        const remove = await withC({ [`DELETE ${ONE}`]: refused(404, 'comment_not_found') });
        await remove.store.deleteComment(C.id);
        expect([listed(remove.store), holds(remove.store)]).toEqual([['change'], false]);
      });

      it.each([
        [
          'comment_deleted under Comments',
          'comments',
          refused(409, 'comment_deleted'),
          ok(deletedForm(C)),
          ['C deleted'],
          [],
        ],
        [
          'comment_deleted with a failed read',
          'everything',
          refused(409, 'comment_deleted'),
          'offline',
          ['change', 'C gone'],
          ['change'],
        ],
        [
          'gone',
          'everything',
          refused(404, 'comment_not_found'),
          'offline',
          ['change', 'C gone'],
          ['change'],
        ],
        [
          'comment_deleted under Everything',
          'everything',
          refused(409, 'comment_deleted'),
          ok(deletedForm(C)),
          ['change', 'C deleted'],
          ['change', 'C deleted'],
        ],
      ] as const)(
        'keeps the row of an open edit after %s until it closes, its body blanked at once',
        async (_, show, answer, read, open, closed) => {
          const { store } = await withC({ [`PATCH ${ONE}`]: answer, [`GET ${ONE}`]: read }, show);
          store.holdComment(C.id);
          await store.editComment(C.id, 'Mine', 1);
          expect([listed(store), holds(store)]).toEqual([open, false]);
          store.holdComment(null);
          expect(listed(store)).toEqual(closed);
        },
      );

      it('reads one comment: puts the newer one in place, and answers gone or null', async () => {
        const newer = { ...C, body: 'Newer', version: 3 };
        const { store } = await withC({
          [`GET ${ONE}`]: [ok(newer), { status: 500, body: '' }, refused(404, 'comment_not_found')],
        });
        expect([await store.readComment(C.id), store.activity().at(-1)]).toEqual([
          newer,
          item(newer),
        ]);
        expect(await store.readComment(C.id)).toBeNull();
        expect([await store.readComment(C.id), listed(store)]).toEqual(['gone', ['change']]);
      });

      it('never keeps the body of a deleted comment a read answers', async () => {
        const { store } = await withC({ [`GET ${ONE}`]: ok({ ...deletedForm(C), body: MARK }) });
        const read = await store.readComment(C.id);
        expect([read !== null && read !== 'gone' && read.body, holds(store)]).toEqual(['', false]);
      });

      it.each([
        ['add', (store: IssueStore) => store.addComment('Mine', 'x')],
        ['edit', (store: IssueStore) => store.editComment(C.id, 'Mine', 1)],
        ['delete', (store: IssueStore) => store.deleteComment(C.id)],
      ] as const)('reads the project again after a 403 or an archive on %s', async (_, call) => {
        for (const reply of [FORBIDDEN, refused(409, 'project_archived')]) {
          const archived = { ...FLEET, archivedAt: '2026-11-24T10:00:00.000Z' };
          const { store, server } = await withC({
            [ADD]: reply,
            [`PATCH ${ONE}`]: reply,
            [`DELETE ${ONE}`]: reply,
            'GET /projects/FLT': [ok(FLEET), ok(archived)],
          });
          await call(store);
          expect([
            server.calls.filter((each) => each.path === '/projects/FLT').length,
            store.project()?.archivedAt,
          ]).toEqual([2, archived.archivedAt]);
          TestBed.resetTestingModule();
          vi.restoreAllMocks();
        }
      });

      it('drops an answer that arrives after another issue was opened', async () => {
        let release: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => (release = resolve));
        const { store } = await setup(
          { [ADD]: ok(C), [`PATCH ${ONE}`]: ok(C), [`DELETE ${ONE}`]: { status: 204 } },
          gate,
          undefined,
          ANNA,
        );
        const calls = [
          store.addComment('Mine', C.id),
          store.editComment(C.id, 'Mine', 1),
          store.deleteComment(C.id),
        ];
        const reload = store.load('FLT-449');
        release();
        await reload;
        expect(await Promise.all(calls)).toEqual([
          { ok: false, reason: 'dropped' },
          { ok: false, reason: 'dropped' },
          { ok: false, reason: 'dropped' },
        ]);
        expect(store.activity()).toEqual([]);
      });
    });
  });
});

describe('IssueStore links', () => {
  afterEach(() => vi.restoreAllMocks());
  const LINKS = 'GET /issues/FLT-449/links';
  const ADD = 'POST /issues/FLT-449/links';
  const remove = (link: IssueLink) => `DELETE /issues/FLT-449/links/${link.id}`;
  const listed = (key: string, name: string, rest: Partial<ProjectListItem> = {}) => ({
    id: `019aa0c0-0000-7000-8003-${String(key.length).padStart(12, '0')}`,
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
    ...rest,
  });
  const DISPATCH = listed('DSP', 'Dispatch');
  const blocker = issueLink('FLT-1', 'blocked_by');
  const doneBlocker = issueLink('FLT-2', 'blocked_by', { done: true });
  const blocks = issueLink('FLT-3', 'blocks');
  const relates = issueLink('FLT-5', 'relates');
  const cross = issueLink('DSP-212', 'blocked_by');
  const keys = (store: IssueStore) => store.links().map((link) => `${link.as} ${link.issue.key}`);
  const count = (server: { calls: { method: string; path: string }[] }, path: string) =>
    server.calls.filter((call) => call.method === 'GET' && call.path === path).length;
  const ACTIVITY = '/issues/FLT-449/activity';

  it('parses a delivery issue that delivers an idea, a delivers link and a status update in Activity (Ideas plan call 4)', async () => {
    const update = {
      type: 'comment',
      id: '019aa0c0-0000-7000-8000-0000000009a1',
      issueKey: 'FLT-449',
      author: { id: '019aa0c0-0000-7000-8000-000000000001', name: 'Anna K.', image: null },
      occurredAt: '2026-11-19T10:00:00.000Z',
      via: 'web',
      clientName: null,
      body: '',
      version: 1,
      editedAt: null,
      deleted: null,
      health: 'at_risk',
    };
    const { store } = await setup({
      'GET /issues/FLT-449': ok(
        fleetIssue({
          delivers: { key: 'IDEA-3', title: 'Drivers can work a whole shift without signal' },
        }),
      ),
      [LINKS]: ok({ items: [blocker, issueLink('IDEA-3', 'delivers')] }),
      'GET /issues/FLT-449/activity': ok({ items: [update], nextCursor: null }),
    });
    expect([store.state(), store.issue()?.delivers, store.issue()?.projectKind]).toEqual([
      'ready',
      { key: 'IDEA-3', title: 'Drivers can work a whole shift without signal' },
      'delivery',
    ]);
    expect(keys(store)).toEqual(['blocked_by FLT-1', 'delivers IDEA-3']);
    expect(store.activity().map((item) => item.type === 'comment' && item.health)).toEqual([
      'at_risk',
    ]);
  });

  it('reads the links with the page', async () => {
    const { store, server } = await setup({ [LINKS]: ok({ items: [blocker, blocks] }) });
    expect([store.state(), keys(store), count(server, '/issues/FLT-449/links')]).toEqual([
      'ready',
      ['blocked_by FLT-1', 'blocks FLT-3'],
      1,
    ]);
  });

  it('fails the page when the links cannot be read, as a failed Activity does', async () => {
    const { store } = await setup({ [LINKS]: { status: 500, body: '' } });
    expect([store.state(), store.links()]).toEqual(['failed', []]);
  });

  it('empties the links, the project list and the pending rows when the next issue loads', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { store } = await setup(
      {
        [LINKS]: [ok({ items: [cross] }), { status: 500, body: '' }],
        'GET /projects': ok([DISPATCH]),
        [ADD]: ok(blocker),
      },
      gate,
    );
    void store.undoRemove(blocks);
    expect([store.projects()?.length, store.pending().size]).toEqual([1, 1]);
    const next = store.load('FLT-449');
    expect([store.links(), store.projects(), store.pending().size]).toEqual([[], null, 0]);
    release();
    await next;
  });

  it('reads the project list after the links when a link reaches another project', async () => {
    const { store, server } = await setup({
      [LINKS]: ok({ items: [blocker, cross] }),
      'GET /projects': ok([DISPATCH]),
    });
    expect([count(server, '/projects'), store.projects()?.[0]?.key]).toEqual([1, 'DSP']);
  });

  it('holds the page until the project list is there when a link reaches another project, so no Remove comes in later', async () => {
    const { store } = await setup({
      [LINKS]: ok({ items: [cross] }),
      'GET /projects': ok([DISPATCH]),
    });
    const atReady: unknown[] = [];
    const set = store.state.set.bind(store.state);
    vi.spyOn(store.state, 'set').mockImplementation((value) => {
      if (value === 'ready') atReady.push(store.projects()?.map((project) => project.key));
      set(value);
    });
    await store.load('FLT-449');
    expect(atReady).toEqual([['DSP']]);
  });

  it('does not read the project list when every link stays in this project', async () => {
    const { store, server } = await setup({ [LINKS]: ok({ items: [blocker] }) });
    expect([count(server, '/projects'), store.projects()]).toEqual([0, null]);
  });

  it('keeps the page and no project list when that list cannot be read', async () => {
    const { store } = await setup({
      [LINKS]: ok({ items: [cross] }),
      'GET /projects': { status: 500, body: '' },
    });
    expect([store.state(), store.projects()]).toEqual(['ready', null]);
  });

  it('reads the project list when the page asks, as the picker opens', async () => {
    const { store, server } = await setup({ 'GET /projects': ok([DISPATCH]) });
    expect(store.projects()).toBeNull();
    await store.loadProjects();
    expect([store.projects()?.[0]?.name, count(server, '/projects')]).toEqual(['Dispatch', 1]);
  });

  it('links, puts the link where the order puts it, and reads Activity again but not the issue', async () => {
    const added = issueLink('FLT-9', 'blocked_by');
    const { store, server, writes } = await setup({
      [LINKS]: ok({ items: [blocker, doneBlocker, blocks, relates] }),
      [ADD]: [
        { status: 201, body: added },
        { status: 201, body: issueLink('FLT-10', 'blocked_by', { done: true }) },
        { status: 201, body: issueLink('FLT-11', 'duplicates') },
        { status: 201, body: issueLink('FLT-12', 'relates') },
      ],
    });
    const before = [count(server, ACTIVITY), count(server, '/issues/FLT-449')];
    expect(await store.addLink('blocked_by', 'FLT-9')).toEqual({ ok: true, link: added });
    expect(writes()[0]?.body).toEqual({ as: 'blocked_by', other: 'FLT-9' });
    expect([count(server, ACTIVITY), count(server, '/issues/FLT-449')]).toEqual([
      before[0]! + 1,
      before[1],
    ]);
    await store.addLink('blocked_by', 'FLT-10');
    await store.addLink('duplicates', 'FLT-11');
    await store.addLink('relates', 'FLT-12');
    expect(keys(store)).toEqual([
      'blocked_by FLT-1',
      'blocked_by FLT-9',
      'blocked_by FLT-2',
      'blocked_by FLT-10',
      'blocks FLT-3',
      'duplicates FLT-11',
      'relates FLT-5',
      'relates FLT-12',
    ]);
  });

  it.each([
    ['a live read', (store: IssueStore) => store.live()],
    [
      'a quiet read again (a pane changed something)',
      (store: IssueStore) => store.load('FLT-449', true),
    ],
  ] as const)(
    'keeps a link added while %s of the links was on its way: a link changes no version (live-minors review)',
    async (_, read) => {
      const { store, server } = await setup({
        [LINKS]: ok({ items: [blocker] }),
        [ADD]: { status: 201, body: issueLink('FLT-9', 'relates') },
      });
      let open = () => undefined as void;
      const gate = new Promise<void>((resolve) => (open = resolve));
      let asked = false;
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        if ((init?.method ?? 'GET') === 'GET' && String(input).endsWith('/issues/FLT-449/links')) {
          asked = true;
          await gate;
        }
        return server.fetch(input, init);
      });
      const reading = read(store);
      await vi.waitFor(() => expect(asked).toBe(true));
      // The add answers while the links read, which left before it, is held.
      expect((await store.addLink('relates', 'FLT-9')).ok).toBe(true);
      open();
      await reading;
      expect(keys(store)).toEqual(['blocked_by FLT-1', 'relates FLT-9']);
    },
  );

  it('keeps a link whose add began while a quiet read again read the issue and answered after its links read left', async () => {
    const { store, server } = await setup({
      [LINKS]: ok({ items: [blocker] }),
      [ADD]: { status: 201, body: issueLink('FLT-9', 'relates') },
    });
    const holds = new Map<string, { asked: boolean; open: () => void; gate: Promise<void> }>();
    for (const what of ['GET /issues/FLT-449', 'GET /issues/FLT-449/links', 'POST /links']) {
      let open = () => undefined as void;
      const gate = new Promise<void>((resolve) => (open = resolve));
      holds.set(what, { asked: false, open: () => open(), gate });
    }
    const hold = (what: string) => holds.get(what)!;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const method = init?.method ?? 'GET';
      const url = String(input);
      const what =
        method === 'POST' && url.endsWith('/links')
          ? 'POST /links'
          : method === 'GET' && url.endsWith('/issues/FLT-449')
            ? 'GET /issues/FLT-449'
            : method === 'GET' && url.endsWith('/issues/FLT-449/links')
              ? 'GET /issues/FLT-449/links'
              : null;
      if (what) {
        hold(what).asked = true;
        await hold(what).gate;
      }
      return server.fetch(input, init);
    });
    const reading = store.load('FLT-449', true);
    await vi.waitFor(() => expect(hold('GET /issues/FLT-449').asked).toBe(true));
    // The add begins while the issue is read, and answers only after the links read left.
    const adding = store.addLink('relates', 'FLT-9');
    await vi.waitFor(() => expect(hold('POST /links').asked).toBe(true));
    hold('GET /issues/FLT-449').open();
    await vi.waitFor(() => expect(hold('GET /issues/FLT-449/links').asked).toBe(true));
    hold('POST /links').open();
    expect((await adding).ok).toBe(true);
    hold('GET /issues/FLT-449/links').open();
    await reading;
    expect(keys(store)).toEqual(['blocked_by FLT-1', 'relates FLT-9']);
  });

  it('keeps one row, in its place, when the server answers that the link already exists', async () => {
    const { store } = await setup({
      [LINKS]: ok({ items: [blocker, issueLink('FLT-9', 'blocked_by'), blocks] }),
      [ADD]: ok(blocker),
    });
    expect(await store.addLink('blocked_by', 'FLT-1')).toEqual({ ok: true, link: blocker });
    expect(keys(store)).toEqual(['blocked_by FLT-1', 'blocked_by FLT-9', 'blocks FLT-3']);
  });

  it.each([
    [refused(409, 'already_linked', { as: 'blocks' }), { reason: 'already_linked', as: 'blocks' }],
    [
      refused(422, 'link_loop', { path: ['FLT-449', 'FLT-7', 'FLT-9'] }),
      { reason: 'link_loop', path: ['FLT-449', 'FLT-7', 'FLT-9'] },
    ],
    [refused(422, 'link_loop_unchecked'), { reason: 'link_loop_unchecked' }],
    [refused(404, 'issue_not_found'), { reason: 'not_found' }],
    [FORBIDDEN, { reason: 'forbidden' }],
    [refused(409, 'project_archived'), { reason: 'archived' }],
    [refused(409, 'already_linked'), { reason: 'failed' }],
    [refused(422, 'link_loop', { path: 'FLT-9' }), { reason: 'failed' }],
    [refused(422, 'validation_failed', { fields: { other: 'self' } }), { reason: 'failed' }],
    [{ status: 500, body: '' }, { reason: 'failed' }],
    ['offline', { reason: 'failed' }],
  ] as [Reply, object][])(
    'answers a refused link %j as %j, keeps the links and reads no Activity',
    async (reply, outcome) => {
      const { store, server } = await setup({ [LINKS]: ok({ items: [blocker] }), [ADD]: reply });
      const activity = count(server, ACTIVITY);
      expect(await store.addLink('blocked_by', 'FLT-9')).toEqual({ ok: false, ...outcome });
      expect([keys(store), count(server, ACTIVITY)]).toEqual([['blocked_by FLT-1'], activity]);
    },
  );

  it("reads the page's project again after a 403 or an archive, and the project list when the other end is elsewhere", async () => {
    const { store, server } = await setup({
      [LINKS]: ok({ items: [cross] }),
      'GET /projects': [ok([DISPATCH]), ok([{ ...DISPATCH, role: 'Viewer' }])],
      'GET /projects/FLT': [ok(FLEET), ok({ ...FLEET, role: 'Viewer' })],
      [ADD]: [FORBIDDEN, refused(409, 'project_archived')],
    });
    expect(await store.addLink('blocks', 'DSP-214')).toEqual({ ok: false, reason: 'forbidden' });
    expect([
      store.project()?.role,
      store.projects()?.[0]?.role,
      count(server, '/projects/FLT'),
      count(server, '/projects'),
    ]).toEqual(['Viewer', 'Viewer', 2, 2]);
    expect(await store.addLink('blocks', 'DSP-215')).toEqual({ ok: false, reason: 'archived' });
    expect([count(server, '/projects/FLT'), count(server, '/projects')]).toEqual([3, 3]);
  });

  it('reads the project again, but not the project list, after a refusal within this project', async () => {
    const { store, server } = await setup({
      [LINKS]: ok({ items: [cross] }),
      'GET /projects': ok([DISPATCH]),
      [ADD]: refused(409, 'project_archived'),
      [remove(blocker)]: FORBIDDEN,
    });
    await store.addLink('blocks', 'FLT-14');
    await store.removeLink(blocker);
    expect([count(server, '/projects/FLT'), count(server, '/projects')]).toEqual([3, 1]);
  });

  it.each([
    [FORBIDDEN, 'forbidden'],
    [refused(409, 'project_archived'), 'archived'],
  ] as [Reply, string][])(
    'reads the project and the project list again when a cross-project remove is answered %j',
    async (reply, reason) => {
      const { store, server } = await setup({
        [LINKS]: ok({ items: [cross] }),
        'GET /projects': [ok([DISPATCH]), ok([{ ...DISPATCH, role: 'Viewer' }])],
        'GET /projects/FLT': [ok(FLEET), ok({ ...FLEET, role: 'Viewer' })],
        [remove(cross)]: reply,
      });
      expect(await store.removeLink(cross)).toEqual({ ok: false, reason });
      expect([
        store.project()?.role,
        store.projects()?.[0]?.role,
        count(server, '/projects/FLT'),
        count(server, '/projects'),
        keys(store),
      ]).toEqual(['Viewer', 'Viewer', 2, 2, ['blocked_by DSP-212']]);
    },
  );

  it('removes a link and reads Activity again', async () => {
    const { store, server, writes } = await setup({
      [LINKS]: ok({ items: [blocker, blocks] }),
      [remove(blocker)]: { status: 204 },
    });
    const activity = count(server, ACTIVITY);
    expect(await store.removeLink(blocker)).toEqual({ ok: true });
    expect([keys(store), writes().map((call) => call.method), count(server, ACTIVITY)]).toEqual([
      ['blocks FLT-3'],
      ['DELETE'],
      activity + 1,
    ]);
  });

  it('puts the live link in place of the row when the pair was linked again meanwhile', async () => {
    const live = { ...blocker, id: '019aa0c0-0000-7000-8001-000000009999', as: 'relates' };
    const { store } = await setup({
      [LINKS]: ok({ items: [blocker, blocks] }),
      [remove(blocker)]: refused(409, 'link_replaced', { link: live }),
    });
    expect(await store.removeLink(blocker)).toEqual({
      ok: false,
      reason: 'link_replaced',
      link: live,
    });
    expect(store.links()).toEqual([blocks, live]);
  });

  it.each([
    [refused(404, 'link_not_found'), 'link_not_found', ['blocks FLT-3']],
    [FORBIDDEN, 'forbidden', ['blocked_by FLT-1', 'blocks FLT-3']],
    [refused(409, 'project_archived'), 'archived', ['blocked_by FLT-1', 'blocks FLT-3']],
    [
      refused(409, 'link_replaced', { link: 'FLT-1' }),
      'failed',
      ['blocked_by FLT-1', 'blocks FLT-3'],
    ],
    [refused(404, 'not_found'), 'failed', ['blocked_by FLT-1', 'blocks FLT-3']],
    ['offline', 'failed', ['blocked_by FLT-1', 'blocks FLT-3']],
  ] as [Reply, string, string[]][])(
    'answers a refused remove %j as %s and reads no Activity',
    async (reply, reason, rows) => {
      const { store, server } = await setup({
        [LINKS]: ok({ items: [blocker, blocks] }),
        [remove(blocker)]: reply,
      });
      const activity = count(server, ACTIVITY);
      expect(await store.removeLink(blocker)).toEqual({ ok: false, reason });
      expect([keys(store), count(server, ACTIVITY)]).toEqual([rows, activity]);
    },
  );

  it('reads the page again when this issue is gone, never "no longer there"', async () => {
    const { store } = await setup({
      'GET /issues/FLT-449': [ok(fleetIssue()), refused(404, 'issue_not_found')],
      [LINKS]: ok({ items: [blocker] }),
      [remove(blocker)]: refused(404, 'issue_not_found'),
    });
    expect(await store.removeLink(blocker)).toEqual({ ok: false, reason: 'dropped' });
    expect(store.state()).toBe('missing');
  });

  it('shows a removed link back at once on Undo, inert until the answer gives its new id', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const again = { ...blocker, id: '019aa0c0-0000-7000-8001-000000008888' };
    const { store, writes } = await setup(
      { [LINKS]: ok({ items: [doneBlocker, blocks] }), [ADD]: { status: 201, body: again } },
      gate,
    );
    const undone = store.undoRemove(blocker);
    expect([keys(store), [...store.pending()]]).toEqual([
      ['blocked_by FLT-1', 'blocked_by FLT-2', 'blocks FLT-3'],
      [blocker.id],
    ]);
    release();
    expect(await undone).toEqual({ ok: true, link: again });
    expect([store.links(), store.pending().size, writes()[0]?.body]).toEqual([
      [again, doneBlocker, blocks],
      0,
      { as: 'blocked_by', other: 'FLT-1' },
    ]);
  });

  it.each([
    [refused(409, 'project_archived'), 'archived'],
    ['offline', 'failed'],
  ] as [Reply, string][])('takes the row back when Undo is answered %j', async (reply, reason) => {
    const { store } = await setup({ [LINKS]: ok({ items: [blocks] }), [ADD]: reply });
    expect(await store.undoRemove(blocker)).toEqual({ ok: false, reason });
    expect([keys(store), store.pending().size]).toEqual([['blocks FLT-3'], 0]);
  });

  it('drops an answer that arrives after another issue was opened', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { store } = await setup(
      {
        [LINKS]: [ok({ items: [blocker] }), ok({ items: [blocks] })],
        [ADD]: ok(issueLink('FLT-9', 'relates')),
        [remove(blocker)]: { status: 204 },
      },
      gate,
    );
    const calls = [store.addLink('relates', 'FLT-9'), store.removeLink(blocker)];
    const reload = store.load('FLT-449');
    release();
    await reload;
    expect(await Promise.all(calls)).toEqual([
      { ok: false, reason: 'dropped' },
      { ok: false, reason: 'dropped' },
    ]);
    expect(keys(store)).toEqual(['blocks FLT-3']);
  });

  it("names the archived project: the page's own, the other end's when the list holds it, else none", async () => {
    const { store } = await setup({
      [LINKS]: ok({ items: [cross] }),
      'GET /projects': ok([DISPATCH]),
    });
    expect([
      store.archivedName('DSP-214'),
      store.archivedName('FLT-14'),
      store.archivedName('DPF-41'),
    ]).toEqual(['Dispatch', 'Fleet', null]);
    store.project.set({ ...FLEET, archivedAt: '2026-11-25T10:00:00.000Z' });
    expect(store.archivedName('DSP-214')).toBe('Fleet');
  });
});

// Issue preview plan, task 2a.1: a walk or a close never drops a save the server confirmed.
describe('IssueStore: drain and confirmed', () => {
  afterEach(() => vi.restoreAllMocks());
  const OTHER = {
    'GET /issues/FLT-450': ok(
      fleetIssue({
        id: '019aa0c0-0000-7000-8000-000000000450',
        key: 'FLT-450',
        title: 'Map tiles',
      }),
    ),
    'GET /issues/FLT-450/activity': ok({ items: [], nextCursor: null }),
    'GET /issues/FLT-450/links': ok({ items: [] }),
  };
  const gated = () => {
    let release = () => undefined as void;
    const gate = new Promise<void>((done) => (release = done));
    return { gate, release: () => release() };
  };
  const posted = {
    id: '019aa0c0-0000-7000-8000-000000000901',
    issueKey: 'FLT-449',
    author: PEOPLE[0]!,
    occurredAt: '2026-11-27T09:00:00.000Z',
    via: 'web',
    clientName: null,
    body: 'Seen on the depot tablet.',
    version: 1,
    editedAt: null,
    deleted: null,
    health: null,
  };

  it('resolves at once with nothing in flight, and the first load hands nothing over', async () => {
    const { store } = await setup({});
    const handed: string[] = [];
    store.onConfirmed = (issue) => handed.push(issue.title);
    expect(store.busy()).toBe(false);
    await store.drain();
    expect(handed).toEqual([]);
  });

  it('waits for a title save, hands its answer over, then the next key loads with the save drawn nowhere else', async () => {
    const { gate, release } = gated();
    const { store, writes } = await setup(
      {
        'PATCH /issues/FLT-449': ok(fleetIssue({ version: 4, title: 'Sign-in loop on tablets' })),
        ...OTHER,
      },
      gate,
    );
    const handed: string[] = [];
    store.onConfirmed = (issue) => handed.push(`${issue.key} ${issue.title} ${issue.version}`);
    const saving = store.update({ title: 'Sign-in loop on tablets' });
    expect(store.busy()).toBe(true);
    let drained = false;
    const draining = store.drain().then(() => (drained = true));
    await Promise.resolve();
    expect(drained).toBe(false);
    release();
    await draining;
    expect(await saving).toEqual({ ok: true });
    expect(handed).toEqual(['FLT-449 Sign-in loop on tablets 4']);
    await store.load('FLT-450');
    expect([writes().length, store.issue()?.key, store.busy()]).toEqual([1, 'FLT-450', false]);
  });

  it('sends a queued second change before the drain resolves, each answer handed over in turn', async () => {
    const { gate, release } = gated();
    const { store, writes } = await setup(
      {
        'PATCH /issues/FLT-449': [
          ok(fleetIssue({ version: 4, title: 'A' })),
          ok(fleetIssue({ version: 5, title: 'A', priority: 'high' })),
        ],
      },
      gate,
    );
    const handed: number[] = [];
    store.onConfirmed = (issue) => handed.push(issue.version);
    void store.update({ title: 'A' });
    void store.update({ priority: 'high' });
    const draining = store.drain();
    release();
    await draining;
    expect([writes().length, handed]).toEqual([2, [4, 5]]);
  });

  it('waits for a link added and a comment posted, and their reads of Activity', async () => {
    const { gate, release } = gated();
    const { store, server } = await setup(
      {
        'POST /issues/FLT-449/links': ok(issueLink('FLT-9', 'relates')),
        'POST /issues/FLT-449/comments': { status: 201, body: posted },
      },
      gate,
    );
    const linking = store.addLink('relates', 'FLT-9');
    const commenting = store.addComment('Seen on the depot tablet.', posted.id);
    const draining = store.drain();
    release();
    await draining;
    const reads = server.calls.filter((call) => call.path === '/issues/FLT-449/activity').length;
    expect([store.busy(), reads >= 2]).toEqual([false, true]);
    expect((await linking).ok && (await commenting).ok).toBe(true);
  });

  it('resolves after a refused save too, handing nothing over', async () => {
    const { gate, release } = gated();
    const { store } = await setup({ 'PATCH /issues/FLT-449': refused(500, 'internal') }, gate);
    const handed: unknown[] = [];
    store.onConfirmed = (issue) => handed.push(issue);
    const saving = store.update({ title: 'A' });
    const draining = store.drain();
    release();
    await draining;
    expect([await saving, handed]).toEqual([{ ok: false, reason: 'not_saved' }, []]);
  });

  it('hands over an answer that arrives after another key was loaded, without drawing it', async () => {
    const { gate, release } = gated();
    const { store, held } = await setup(
      {
        'PATCH /issues/FLT-449': ok(fleetIssue({ version: 4, title: 'Sign-in loop on tablets' })),
        ...OTHER,
      },
      gate,
    );
    const handed: string[] = [];
    store.onConfirmed = (issue) => handed.push(`${issue.key} ${issue.title}`);
    const saving = store.update({ title: 'Sign-in loop on tablets' });
    // On its way to the server before the next key loads.
    await vi.waitFor(() => expect(held()).toBe(1));
    const loading = store.load('FLT-450');
    release();
    await Promise.all([saving, loading]);
    expect([await saving, handed, store.issue()?.title]).toEqual([
      { ok: false, reason: 'dropped' },
      ['FLT-449 Sign-in loop on tablets'],
      'Map tiles',
    ]);
  });

  it('accepts no write while no issue is confirmed', async () => {
    const { store, writes } = await setup({ 'GET /issues/FLT-449': refused(500, 'internal') });
    expect([await store.update({ title: 'A' }), writes()]).toEqual([
      { ok: false, reason: 'dropped' },
      [],
    ]);
  });
});

describe('IssueStore opening is reading (For you plan task 1.5)', () => {
  const seen = (calls: readonly { method: string; path: string }[]) =>
    calls
      .filter((call) => call.path.endsWith('/seen'))
      .map((call) => `${call.method} ${call.path}`);

  it('stamps the issue once, on its first ready answer, and not after a save or a quiet read', async () => {
    const { store, server } = await setup({
      'PATCH /issues/FLT-449': ok(fleetIssue({ version: 4 })),
      'POST /issues/FLT-449/seen': { status: 204 },
    });
    expect(store.state()).toBe('ready');
    expect(seen(server.calls)).toEqual(['POST /issues/FLT-449/seen']);
    await store.update({ title: 'Sign-in loop on tablets' });
    await store.load('FLT-449', true);
    expect(seen(server.calls)).toEqual(['POST /issues/FLT-449/seen']);
  });

  it("stamps a walk's next key, and the first again when the walk comes back to it", async () => {
    const next = fleetIssue({ id: '019aa0c0-0000-7000-8000-000000000450', key: 'FLT-450' });
    const { store, server } = await setup({
      'GET /issues/FLT-450': ok(next),
      'GET /issues/FLT-450/activity': ok({ items: [], nextCursor: null }),
      'GET /issues/FLT-450/links': ok({ items: [] }),
    });
    await store.load('FLT-450');
    await store.load('FLT-449');
    expect(seen(server.calls)).toEqual([
      'POST /issues/FLT-449/seen',
      'POST /issues/FLT-450/seen',
      'POST /issues/FLT-449/seen',
    ]);
  });

  it("never stamps a deleted issue's read-only view, nor a missing one", async () => {
    const { store, server } = await setup({
      'GET /issues/FLT-449': refused(404, 'issue_not_found'),
      'GET /projects/FLT': ok({ ...FLEET, role: 'Admin' }),
      'GET /issues/FLT-449/deleted': ok({
        ...fleetIssue(),
        deleted: { at: '2026-11-20T08:00:00.000Z', by: PEOPLE[0] },
        restorable: true,
      }),
    });
    expect(store.state()).toBe('deleted');
    await store.load('FLT-451');
    expect(store.state()).toBe('missing');
    expect(seen(server.calls)).toEqual([]);
  });

  it('keeps the page as it is when the stamp fails', async () => {
    const { store } = await setup({ 'POST /issues/FLT-449/seen': 'offline' });
    await Promise.resolve();
    expect(store.state()).toBe('ready');
    expect(store.issue()?.key).toBe('FLT-449');
  });
});

describe('IssueStore following (For you plan task 3.2)', () => {
  const FOLLOWS = { following: true, why: 'assigned', hand: null, waiting: null };

  it('reads the follow with the page, in its parallel batch, and keeps it through a quiet read', async () => {
    const { store, server } = await setup({ 'GET /issues/FLT-449/follow': ok(FOLLOWS) });
    const paths = server.calls.map((call) => call.path);
    expect([
      store.follow(),
      paths.indexOf('/issues/FLT-449/follow') < paths.indexOf('/issues/FLT-449/links') + 2,
    ]).toEqual([FOLLOWS, true]);
    await store.load('FLT-449', true);
    expect(store.follow()).toEqual(FOLLOWS);
  });

  it('draws no follow when its read fails, and the issue is ready all the same', async () => {
    const { store } = await setup({ 'GET /issues/FLT-449/follow': { status: 500, body: '' } });
    expect([store.state(), store.follow()]).toEqual(['ready', null]);
  });

  it('turns following over and answers the choice that undoes it; a failure changes nothing', async () => {
    const { store, server } = await setup({
      'GET /issues/FLT-449/follow': ok(FOLLOWS),
      'PUT /issues/FLT-449/follow': [
        ok({ following: false, why: null, hand: null, waiting: null }),
        'offline',
      ],
    });
    expect(await store.toggleFollow()).toEqual({
      key: 'FLT-449',
      after: { following: false, why: null, hand: null, waiting: null },
      undo: 'default',
    });
    expect(await store.putFollowBack('default')).toBe('failed');
    expect([
      store.follow()?.following,
      server.calls.filter((c) => c.method === 'PUT').length,
    ]).toEqual([false, 2]);
  });
});
