import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import type { AuthMethods } from '@wilco/contracts';
import { SessionClient, type DevSignInResult } from '../session/session.client';
import { SessionStore, type SessionStatus } from '../session/session.store';
import { LEAVE_APP, SignInPage, returnPath } from './sign-in-page';

async function render(
  options: {
    methods?: AuthMethods;
    error?: string;
    /** Where a request that met an ended session asks to go back to. */
    returnUrl?: string;
    dev?: DevSignInResult;
    /** What the API gives as the address to continue at Google. */
    googleUrl?: string | null;
    /** The session status a refresh ends in. */
    refreshed?: SessionStatus;
  } = {},
) {
  const client = {
    methods: () => Promise.resolve(options.methods ?? { google: true, dev: true }),
    devSignIn: vi.fn(() => Promise.resolve(options.dev ?? 'ok')),
    googleUrl: vi.fn(() =>
      Promise.resolve(
        options.googleUrl === undefined ? 'https://accounts.example.com/start' : options.googleUrl,
      ),
    ),
  };
  const status = signal<SessionStatus>('signedOut');
  const store = {
    status,
    refresh: vi.fn(async () => status.set(options.refreshed ?? 'ready')),
  };
  const leave = vi.fn();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: client },
      { provide: SessionStore, useValue: store },
      { provide: LEAVE_APP, useValue: leave },
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: {
            queryParamMap: convertToParamMap({
              ...(options.error ? { error: options.error } : {}),
              ...(options.returnUrl === undefined ? {} : { returnUrl: options.returnUrl }),
            }),
          },
        },
      },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(SignInPage);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const alert = () => el.querySelector('[role="alert"]')?.textContent?.trim();
  const google = () =>
    [...el.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Sign in with Google',
    );
  const submit = async (email: string, name: string) => {
    for (const [field, value] of [
      ['email', email],
      ['name', name],
    ] as const) {
      const input = el.querySelector<HTMLInputElement>(`input[name="${field}"]`);
      if (!input) throw new Error(`no field ${field}`);
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };
  const retry = () =>
    [...el.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Try again');
  return { fixture, el, client, store, leave, navigate, alert, google, submit, retry };
}

describe('SignInPage', () => {
  it('has one page heading, two labelled fields and nothing to say', async () => {
    const { el, alert } = await render();
    expect([...el.querySelectorAll('h1')].map((heading) => heading.textContent?.trim())).toEqual([
      'Sign in',
    ]);
    const labels = [...el.querySelectorAll('label')].map((label) => [
      label.textContent?.trim(),
      (label.control as HTMLInputElement | null)?.name,
    ]);
    expect(labels).toEqual([
      ['Email', 'email'],
      ['Name', 'name'],
    ]);
    expect(alert()).toBeUndefined();
  });
  it('offers only the methods that are on', async () => {
    const onlyGoogle = await render({ methods: { google: true, dev: false } });
    expect([
      onlyGoogle.google() !== undefined,
      onlyGoogle.el.querySelector('form') !== null,
    ]).toEqual([true, false]);
    const onlyDev = await render({ methods: { google: false, dev: true } });
    expect([onlyDev.google() !== undefined, onlyDev.el.querySelector('form') !== null]).toEqual([
      false,
      true,
    ]);
  });
  it.each([
    ['domain_not_allowed', 'This account is not from an allowed domain.'],
    ['user_disabled', 'This account has been disabled.'],
    ['unable_to_get_user_info', 'Sign-in failed. Try again.'],
    ['state_mismatch', 'Sign-in failed. Try again.'],
    ['UNKNOWN', 'Sign-in failed. Try again.'],
    ['<b>anything</b>', 'Sign-in failed. Try again.'],
    ['server_error', 'Something went wrong on our side. Try again in a moment.'],
  ])('explains ?error=%s', async (error, sentence) => {
    expect((await render({ error })).alert()).toBe(sentence);
  });
  it('continues at Google', async () => {
    const { fixture, google, leave } = await render();
    google()?.click();
    await fixture.whenStable();
    expect(leave).toHaveBeenCalledWith('https://accounts.example.com/start');
  });
  it('signs in for development and opens the app', async () => {
    const { client, store, navigate, submit } = await render();
    await submit('anna@example.com', 'Anna K.');
    expect(client.devSignIn).toHaveBeenCalledWith('anna@example.com', 'Anna K.');
    expect(store.refresh).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith('/');
  });
  it.each([
    ['domain_not_allowed', 'This account is not from an allowed domain.'],
    ['user_disabled', 'This account has been disabled.'],
    ['failed', 'Sign-in failed. Try again.'],
  ] as const)('says why a development sign-in answered %s and stays', async (dev, sentence) => {
    const { alert, navigate, submit } = await render({ dev });
    await submit('tom@example.net', 'Tom R.');
    expect(alert()).toBe(sentence);
    expect(navigate).not.toHaveBeenCalled();
  });
  it.each([
    ['error', 'Something went wrong on our side. Try again in a moment.'],
    ['signedOut', 'Sign-in failed. Try again.'],
  ] as const)(
    'stays when the session reads %s after a development sign-in',
    async (refreshed, sentence) => {
      const { alert, navigate, submit } = await render({ refreshed });
      await submit('anna@example.com', 'Anna K.');
      expect(alert()).toBe(sentence);
      expect(navigate).not.toHaveBeenCalled();
    },
  );
  it('moves focus to the sentence after a failed attempt', async () => {
    const { el, submit } = await render({ dev: 'failed' });
    await submit('anna@example.com', 'Anna K.');
    expect(document.activeElement).toBe(el.querySelector('[role="alert"]'));
  });
  it('says so when Google gives no address', async () => {
    const { fixture, google, leave, alert } = await render({ googleUrl: null });
    google()?.click();
    await fixture.whenStable();
    expect(alert()).toBe('Sign-in failed. Try again.');
    expect(leave).not.toHaveBeenCalled();
  });
  it('offers to try again only when the session could not be read', async () => {
    expect((await render()).retry()).toBeUndefined();
    expect((await render({ error: 'domain_not_allowed' })).retry()).toBeUndefined();
    expect((await render({ error: 'server_error' })).retry()).toBeDefined();
  });
  it('tries again and opens the app once the session can be read', async () => {
    const { fixture, store, navigate, retry } = await render({ error: 'server_error' });
    retry()?.click();
    await fixture.whenStable();
    expect(store.refresh).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith('/');
  });
  it('stays and keeps the sentence while the session still cannot be read', async () => {
    const { fixture, alert, navigate, retry } = await render({
      error: 'server_error',
      refreshed: 'error',
    });
    retry()?.click();
    await fixture.whenStable();
    expect(alert()).toBe('Something went wrong on our side. Try again in a moment.');
    expect(navigate).not.toHaveBeenCalled();
  });
  it('keeps Try again where it is while the try is on its way: busy, focused, and saying so', async () => {
    const finish = vi.fn<() => void>();
    const pending = new Promise<void>((resolve) => finish.mockImplementation(resolve));
    const { fixture, store, retry, alert } = await render({ error: 'server_error' });
    store.refresh.mockImplementationOnce(() => pending.then(() => store.status.set('error')));
    const button = retry();
    button?.focus();
    button?.click();
    fixture.detectChanges();
    expect([
      retry() === button,
      button?.getAttribute('aria-busy'),
      button?.disabled,
      document.activeElement === button,
      alert(),
    ]).toEqual([true, 'true', false, true, undefined]);
    finish();
    await fixture.whenStable();
    expect([retry() === button, button?.hasAttribute('aria-busy'), alert()]).toEqual([
      true,
      false,
      'Something went wrong on our side. Try again in a moment.',
    ]);
  });
  it('clears the sentence when the try finds nobody signed in', async () => {
    const { fixture, alert, navigate, retry } = await render({
      error: 'server_error',
      refreshed: 'signedOut',
    });
    retry()?.click();
    await fixture.whenStable();
    expect([alert(), retry(), navigate.mock.calls.length]).toEqual([undefined, undefined, 0]);
  });
  it.each(['devSignIn', 'google', 'retry'] as const)(
    'is busy while %s is on its way',
    async (action) => {
      const finish = vi.fn<() => void>();
      const pending = new Promise<void>((resolve) => finish.mockImplementation(resolve));
      const { fixture, el, client, store, google, retry } = await render({
        error: 'server_error',
        googleUrl: null,
      });
      client.devSignIn.mockImplementationOnce(() => pending.then(() => 'failed' as const));
      client.googleUrl.mockImplementationOnce(() => pending.then(() => null));
      store.refresh.mockImplementationOnce(() => pending.then(() => store.status.set('error')));
      const form = el.querySelector('form');
      // Google and the development sign-in; "Try again" has its own spec above.
      const buttons = () =>
        [...el.querySelectorAll('button')]
          .filter((button) => button.textContent?.trim() !== 'Try again')
          .map((button) => [
            button.textContent?.trim(),
            button.disabled,
            button.getAttribute('aria-busy'),
          ]);
      if (action === 'devSignIn') form?.dispatchEvent(new Event('submit'));
      else if (action === 'google') google()?.click();
      else retry()?.click();
      fixture.detectChanges();
      expect(el.querySelector('.card')?.getAttribute('aria-busy')).toBe('true');
      // The pressed button says it is busy and keeps focus; the other waits, disabled.
      expect(buttons()).toEqual([
        ['Sign in with Google', action !== 'google', action === 'google' ? 'true' : null],
        ['Sign in', action !== 'devSignIn', action === 'devSignIn' ? 'true' : null],
      ]);
      finish();
      await fixture.whenStable();
      expect(el.querySelector('.card')?.hasAttribute('aria-busy')).toBe(false);
      expect(buttons()).toEqual([
        ['Sign in with Google', false, null],
        ['Sign in', false, null],
      ]);
    },
  );
});

describe('SignInPage after an ended session', () => {
  const ENDED = 'Your session ended. Sign in to continue.';
  it('says the session ended, and goes back where the person was after signing in', async () => {
    const { el, navigate, submit } = await render({ returnUrl: '/issues/FLT-2?tab=a' });
    expect(el.querySelector('.card')?.textContent).toContain(ENDED);
    await submit('anna@example.com', 'Anna K.');
    expect(navigate).toHaveBeenCalledWith('/issues/FLT-2?tab=a');
  });
  it('says nothing about a session without a way back', async () => {
    const { el } = await render();
    expect(el.querySelector('.card')?.textContent).not.toContain(ENDED);
  });
  it('goes back after a retry and after Google too', async () => {
    const tried = await render({ error: 'server_error', returnUrl: '/projects/FLT' });
    tried.retry()?.click();
    await tried.fixture.whenStable();
    expect(tried.navigate).toHaveBeenCalledWith('/projects/FLT');
    const google = await render({ returnUrl: '/projects/FLT' });
    google.google()?.click();
    await google.fixture.whenStable();
    expect(google.client.googleUrl).toHaveBeenCalledWith('/projects/FLT');
  });
  it.each([
    [null, '/'],
    ['/issues/FLT-2', '/issues/FLT-2'],
    ['//evil.example.com/x', '/'],
    ['/\\evil.example.com', '/'],
    ['https://evil.example.com', '/'],
    ['javascript:alert(1)', '/'],
    ['issues/FLT-2', '/'],
    ['', '/'],
    ['/sign-in?returnUrl=%2F', '/'],
    ['/\t/evil.example.com', '/'],
    ['/\n/evil.example.com', '/'],
    ['/issues/FLT 2', '/'],
  ])('takes %s as the way back to %s', (value, path) => {
    expect(returnPath(value)).toBe(path);
  });
  it('sends Google back to a checked address only', async () => {
    const { fixture, google, client } = await render({ returnUrl: '//evil.example.com' });
    google()?.click();
    await fixture.whenStable();
    expect(client.googleUrl).toHaveBeenCalledWith('/');
  });
});
