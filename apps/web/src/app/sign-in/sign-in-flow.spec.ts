import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { SessionClient } from '../session/session.client';
import { SessionStore, type SessionStatus } from '../session/session.store';
import { LEAVE_APP, SignInFlow } from './sign-in-flow';

function setUp(query: Record<string, string> = {}, customer = false) {
  let finish = () => undefined as void;
  const held = new Promise<void>((resolve) => (finish = resolve));
  const client = {
    methods: () => Promise.resolve({ google: true, email: false, dev: true }),
    devSignIn: vi.fn(() => held.then(() => 'failed' as const)),
    googleUrl: vi.fn(() => Promise.resolve('https://accounts.example.com/start')),
  };
  const status = signal<SessionStatus>('signedOut');
  const leave = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      SignInFlow,
      provideRouter([]),
      { provide: SessionClient, useValue: client },
      { provide: SessionStore, useValue: { status, customer: () => customer, refresh: vi.fn() } },
      { provide: LEAVE_APP, useValue: leave },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap(query) } },
      },
    ],
  });
  return { flow: TestBed.inject(SignInFlow), client, finish, leave };
}

describe('SignInFlow', () => {
  it('runs one attempt at a time and refuses the others while it is on its way', async () => {
    const { flow, client, finish } = setUp();
    const first = flow.devSignIn('anna@example.com', 'Anna K.');
    const second = flow.devSignIn('tom@example.net', 'Tom R.');
    void flow.google();
    expect([flow.pending(), flow.waits('google'), flow.waits('dev')]).toEqual(['dev', true, false]);
    finish();
    await Promise.all([first, second]);
    expect([client.devSignIn.mock.calls.length, client.googleUrl.mock.calls.length]).toEqual([
      1, 0,
    ]);
    // The attempt is over and says why it failed.
    expect([flow.pending(), flow.sentence()]).toEqual([null, 'Sign-in failed. Try again.']);
  });

  it('opens the support portal as a fresh page for a customer signed in with the development sign-in', async () => {
    const { flow, client, leave } = setUp({}, true);
    client.devSignIn.mockImplementation(() => Promise.resolve('ok' as never));
    await flow.devSignIn('lena@northwind.example', 'Lena P.');
    expect([leave.mock.calls, flow.sentence()]).toEqual([[['/support']], null]);
  });

  it('returns to `next` after Google, and does not say a session ended', async () => {
    const { flow, client } = setUp({ next: '/connect/authorize?client_id=c&state=s' });
    await flow.google();
    expect(client.googleUrl).toHaveBeenCalledWith('/connect/authorize?client_id=c&state=s');
    expect(flow.sessionEnded).toBe(false);
  });

  it('ignores a `next` that leaves the app', async () => {
    const { flow, client } = setUp({ next: '//evil.example.com/x' });
    await flow.google();
    expect(client.googleUrl).toHaveBeenCalledWith('/');
  });
});
