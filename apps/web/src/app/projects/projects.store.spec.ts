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
  openIssueCount: 3,
};

describe('ProjectsStore', () => {
  afterEach(() => vi.restoreAllMocks());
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
});
