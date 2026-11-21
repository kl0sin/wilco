import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { SessionClient } from '../session/session.client';
import { SessionStore, type SessionStatus } from '../session/session.store';
import { LEAVE_APP, SignInFlow } from './sign-in-flow';

function setUp() {
  let finish = () => undefined as void;
  const held = new Promise<void>((resolve) => (finish = resolve));
  const client = {
    methods: () => Promise.resolve({ google: true, dev: true }),
    devSignIn: vi.fn(() => held.then(() => 'failed' as const)),
    googleUrl: vi.fn(() => Promise.resolve('https://accounts.example.com/start')),
  };
  const status = signal<SessionStatus>('signedOut');
  TestBed.configureTestingModule({
    providers: [
      SignInFlow,
      provideRouter([]),
      { provide: SessionClient, useValue: client },
      { provide: SessionStore, useValue: { status, refresh: vi.fn() } },
      { provide: LEAVE_APP, useValue: vi.fn() },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap({}) } },
      },
    ],
  });
  return { flow: TestBed.inject(SignInFlow), client, finish };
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
});
