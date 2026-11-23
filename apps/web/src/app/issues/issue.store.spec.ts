import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ApiClient } from '../api/api-client';
import { fakeServer, type Reply } from '../api/testing';
import { ToastService } from '../toasts/toast.service';
import { SessionClient } from '../session/session.client';
import { ANNA } from '../session/testing';
import { IssueStore } from './issue.store';
import { CUSTOMER, DUE, ESTIMATE, FLEET, SPRINTS, fleetIssue, status } from './testing';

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
async function setup(routes: Record<string, Reply | readonly Reply[]>, hold?: Promise<void>) {
  const server = fakeServer({
    'GET /issues/FLT-449': [ok(fleetIssue()), ok(fresh)],
    'GET /projects/FLT': ok(FLEET),
    'GET /issues/FLT-449/history': ok({ items: [], nextCursor: null }),
    'GET /projects/FLT/people': ok(PEOPLE),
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
      { provide: SessionClient, useValue: { me: () => Promise.resolve(null) } },
      {
        provide: ToastService,
        useFactory: () => {
          throw new Error('The store asked for the toast service.');
        },
      },
    ],
  });
  const store = TestBed.inject(IssueStore);
  await store.load('FLT-449');
  const writes = () => server.calls.filter((call) => call.method !== 'GET');
  return { store, server, writes, held: () => held };
}

describe('IssueStore', () => {
  afterEach(() => vi.restoreAllMocks());
  it("loads the assignees from the project's people, after the issue", async () => {
    const { store, server } = await setup({});
    const paths = server.calls.map((call) => call.path);
    expect([
      store.people().map((person) => person.name),
      paths.indexOf('/issues/FLT-449') < paths.indexOf('/projects/FLT/people'),
      paths.includes('/users'),
    ]).toEqual([['Anna K.', 'Piotr'], true, false]);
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
    expect(server.calls.filter((call) => call.path === '/issues/FLT-449/history')).toHaveLength(2);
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
    expect(server.calls.filter((call) => call.path === '/issues/FLT-449/history')).toHaveLength(2);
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
      ok({ issues: [{ key: 'FLT-449', sprint }] });
    const planRoutes = (extra: Record<string, Reply | readonly Reply[]> = {}) => ({
      'GET /projects/FLT/sprints': ok(SPRINTS),
      'GET /issues/FLT-449/history': [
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

    it('plans the issue into a sprint and reads its history again', async () => {
      const { store, writes } = await setup(
        planRoutes({ 'POST /projects/FLT/order': placed({ number: 15, name: 'Sprint 15' }) }),
      );
      const planning = store.plan(15);
      // Shown at once, as every change of the page is.
      const shown = store.issue()?.sprint;
      expect([
        shown,
        await planning,
        store.issue()?.sprint,
        store.issue()?.version,
        writes(),
        store.history(),
      ]).toEqual([
        { number: 15, name: 'Sprint 15' },
        { ok: true },
        { number: 15, name: 'Sprint 15' },
        fleetIssue().version, // a sprint change bumps no version (decision 19)
        [{ method: 'POST', path: '/projects/FLT/order', body: { keys: ['FLT-449'], sprint: 15 } }],
        [MOVED],
      ]);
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
      expect([await store.plan(15), store.issue()?.sprint, store.history()]).toEqual([
        { ok: false, reason: 'not_saved' },
        null,
        [],
      ]);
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
});
