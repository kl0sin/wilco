import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ApiClient } from '../api/api-client';
import { fakeServer, type Reply } from '../api/testing';
import { ToastService } from '../toasts/toast.service';
import { SessionClient } from '../session/session.client';
import { ANNA } from '../session/testing';
import { IssueStore } from './issue.store';
import { FLEET, fleetIssue, status } from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const refused = (status: number, code: string, extra: object = {}): Reply => ({
  status,
  body: { statusCode: status, code, message: 'Refused.', ...extra },
});
const CONFLICT = refused(409, 'version_conflict', { version: 5 });
const PEOPLE = [
  { ...ANNA.user, organisationRole: 'Owner', disabledAt: null },
  {
    id: '019aa0c0-0000-7000-8000-000000000002',
    name: 'Piotr',
    email: 'piotr@example.com',
    image: null,
    avatar: null,
    organisationRole: 'Member',
    disabledAt: null,
  },
  {
    id: '019aa0c0-0000-7000-8000-000000000003',
    name: 'Jan S.',
    email: 'jan@example.com',
    image: null,
    avatar: null,
    organisationRole: 'Member',
    disabledAt: '2026-11-18T09:00:00.000Z',
  },
];
const fresh = fleetIssue({ version: 5, title: 'Sign-in loop, as Piotr left it' });

/** No toast service and no signed-in session: the store needs neither. `hold` keeps every write unanswered until it is released. */
async function setup(routes: Record<string, Reply | readonly Reply[]>, hold?: Promise<void>) {
  const server = fakeServer({
    'GET /issues/FLT-449': [ok(fleetIssue()), ok(fresh)],
    'GET /projects/FLT': ok(FLEET),
    'GET /issues/FLT-449/history': ok({ items: [], nextCursor: null }),
    'GET /users': ok(PEOPLE),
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
      // The API client's 401 handling needs a session client; nothing here signs in.
      { provide: SessionClient, useValue: {} },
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
  it('knows the people who can be assigned', async () => {
    expect((await setup({})).store.people().map((person) => person.name)).toEqual([
      'Anna K.',
      'Piotr',
    ]);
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
});
