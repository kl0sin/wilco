import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { Me } from '@wilco/contracts';
import { fakeServer } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { ProjectsStore } from './projects.store';

const FLT = {
  id: '019aa0c0-0000-7000-8000-000000000100',
  key: 'FLT',
  name: 'Fleet',
  description: null,
  assignedToMe: 3,
  activity: Array<number>(14).fill(0),
  lastChangeAt: '2026-11-20T14:35:00.000Z',
  recentActors: [],
  visibility: 'organisation',
  kind: 'delivery',
  archivedAt: null,
  sprints: true,
  role: 'Admin',
};

describe('ProjectsStore', () => {
  afterEach(() => vi.restoreAllMocks());
  it('joins the load on its way when asked to ensure the list: one request', async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((done) => (release = done));
    const server = fakeServer({ 'GET /projects': { status: 200, body: [FLT] } });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      await held;
      return server.fetch(input, init);
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      ],
    });
    await TestBed.inject(SessionStore).load();
    const store = TestBed.inject(ProjectsStore);
    const loading = store.load();
    const ensured = store.ensure();
    release();
    await ensured;
    expect(store.projects()).toEqual([FLT]);
    await loading;
    await store.ensure();
    expect(server.calls.length).toBe(1);
  });
  it('says a project’s Customer Service switched in its settings at once, without a read (review I6)', async () => {
    const server = fakeServer({ 'GET /projects': { status: 200, body: [FLT] } });
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      ],
    });
    await TestBed.inject(SessionStore).load();
    const store = TestBed.inject(ProjectsStore);
    await store.load();
    store.markService('FLT', true);
    expect(store.projects()?.[0]?.customerService).toBe(true);
    store.markService('FLT', false);
    expect(store.projects()?.[0]?.customerService).toBe(false);
    expect(server.calls.length).toBe(1);
  });
  it('shows nobody the projects of the person who signed out', async () => {
    let me: Me | null = ANNA;
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      fakeServer({ 'GET /projects': [{ status: 200, body: [FLT] }, 'offline'] }).fetch,
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: SessionClient,
          useValue: { me: () => Promise.resolve(me), signOut: () => Promise.resolve(true) },
        },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const session = TestBed.inject(SessionStore);
    const store = TestBed.inject(ProjectsStore);
    await session.load();
    await store.load();
    expect(store.projects()).toEqual([FLT]);
    await session.signOut();
    expect(store.projects()).toBeNull();
    me = PIOTR;
    await session.refresh();
    expect([store.projects(), store.failed()]).toEqual([null, false]);
    await store.load();
    expect([store.projects(), store.failed()]).toEqual([null, true]);
  });
  it('keeps the list a later load gave when an earlier load answers last', async () => {
    const TWO = { ...FLT, id: '019aa0c0-0000-7000-8000-000000000110', key: 'TWO', name: 'Two' };
    const server = fakeServer({
      'GET /projects': [
        { status: 200, body: [FLT] },
        { status: 200, body: [FLT, TWO] },
      ],
      'POST /projects': {
        status: 201,
        body: {
          id: TWO.id,
          key: 'TWO',
          name: 'Two',
          description: null,
          visibility: 'organisation',
          kind: 'delivery',
          archivedAt: null,
          sprints: true,
        },
      },
    });
    let first = () => undefined as void;
    const slow = new Promise<void>((resolve) => (first = resolve));
    let held = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const answer = server.fetch(input, init);
      if (!held && (init?.method ?? 'GET') === 'GET') {
        held = true;
        await slow;
      }
      return answer;
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      ],
    });
    await TestBed.inject(SessionStore).load();
    const store = TestBed.inject(ProjectsStore);
    const loading = store.load();
    await store.create({ key: 'TWO', name: 'Two', template: 'software' });
    first();
    await loading;
    expect(store.projects()).toEqual([FLT, TWO]);
  });
});
