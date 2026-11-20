import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { fakeServer, type Reply } from '../api/testing';
import { ToastService } from '../toasts/toast.service';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { IssueStore } from './issue.store';
import { FLEET, fleetIssue, status } from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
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

async function setup(routes: Record<string, Reply | readonly Reply[]>) {
  const server = fakeServer({
    'GET /issues/FLT-449': [ok(fleetIssue()), ok(fresh)],
    'GET /projects/FLT': ok(FLEET),
    'GET /issues/FLT-449/history': ok({ items: [], nextCursor: null }),
    'GET /users': ok(PEOPLE),
    ...routes,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      IssueStore,
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const store = TestBed.inject(IssueStore);
  await store.load('FLT-449');
  const writes = () => server.calls.filter((call) => call.method !== 'GET');
  return { store, server, writes, toast: () => TestBed.inject(ToastService).message() };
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
    expect(await saving).toBe(true);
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
    ).toEqual([true, true]);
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
    await moving;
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
    const { store, toast } = await setup({ 'PATCH /issues/FLT-449': 'offline' });
    expect(await store.update({ title: 'Lost' })).toBe(false);
    expect([store.issue()?.title, toast()]).toEqual([
      'Sign-in loop with single sign-on',
      'Your change was not saved. Try again.',
    ]);
  });
  it('reloads and says so when somebody else changed the issue first', async () => {
    const conflict = {
      status: 409,
      body: {
        statusCode: 409,
        code: 'version_conflict',
        message: 'This issue has changed since you loaded it.',
        version: 5,
      },
    };
    const { store, server, toast } = await setup({
      'POST /issues/FLT-449/transition': conflict,
      'PATCH /issues/FLT-449': ok(fresh),
    });
    expect(
      await Promise.all([
        store.move(status('In progress').id, {}),
        store.update({ priority: 'low' }),
      ]),
    ).toEqual([false, false]);
    expect([store.issue(), toast()]).toEqual([
      fresh,
      'This issue changed while you were editing. Your change was not saved.',
    ]);
    expect(server.calls.filter((call) => call.method === 'PATCH')).toEqual([]); // the waiting change was dropped
    expect(server.calls.filter((call) => call.path === '/issues/FLT-449/history')).toHaveLength(2);
  });
});
