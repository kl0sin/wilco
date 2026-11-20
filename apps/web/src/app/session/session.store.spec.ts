import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { Me } from '@wilco/contracts';
import { SessionClient } from './session.client';
import { SessionStore } from './session.store';
import { ANNA } from './testing';

function setup(me: Me | null | 'error' = ANNA) {
  const client = {
    me: vi.fn(() => Promise.resolve(me)),
    signOut: vi.fn(() => Promise.resolve()),
  };
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: SessionClient, useValue: client }],
  });
  return { client, store: TestBed.inject(SessionStore), router: TestBed.inject(Router) };
}

describe('SessionStore', () => {
  it('has nobody before it has asked', () => {
    const { store } = setup();
    expect([store.status(), store.person(), store.role(), store.rules()]).toEqual([
      'loading',
      null,
      null,
      [],
    ]);
  });
  it.each([
    [null, 'signedOut'],
    ['error', 'error'],
  ] as const)('tells nobody from an error: %s is %s', async (me, status) => {
    const { store } = setup(me);
    await store.load();
    expect([store.status(), store.person(), store.role(), store.rules()]).toEqual([
      status,
      null,
      null,
      [],
    ]);
  });
  it('loads the person, their role and their rules once, and again on refresh', async () => {
    const { client, store } = setup();
    await Promise.all([store.load(), store.load()]);
    await store.load();
    expect([store.status(), store.person(), store.role(), store.rules()]).toEqual([
      'ready',
      ANNA.user,
      'Owner',
      ANNA.rules,
    ]);
    expect(client.me).toHaveBeenCalledTimes(1);
    await store.refresh();
    expect(client.me).toHaveBeenCalledTimes(2);
  });
  it('signs out, forgets the person and goes to the sign-in page', async () => {
    const { client, store, router } = setup();
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    await store.load();
    await store.signOut();
    expect(client.signOut).toHaveBeenCalledOnce();
    expect([store.status(), store.person(), store.role(), store.rules()]).toEqual([
      'signedOut',
      null,
      null,
      [],
    ]);
    expect(navigate).toHaveBeenCalledWith('/sign-in');
  });
});
