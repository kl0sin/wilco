import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import type { AuthMethods } from '@wilco/contracts';
import { SessionClient, type DevSignInResult } from '../session/session.client';
import { SessionStore, type SessionStatus } from '../session/session.store';
import { SignInPage } from './sign-in-page';
import { LEAVE_APP, returnPath } from './sign-in-flow';

async function render(
  options: {
    /** What /auth/methods gives: the ways in, null when it could not be read, or a function for an answer the spec holds. */
    methods?: AuthMethods | null | (() => Promise<AuthMethods | null>);
    /** Waits for the page to settle before handing it over (false: a spec that holds an answer). */
    settle?: boolean;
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
    methods: vi.fn(
      typeof options.methods === 'function'
        ? options.methods
        : () =>
            Promise.resolve(
              options.methods === undefined
                ? { google: true, email: false, dev: true }
                : options.methods,
            ),
    ),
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
    customer: () => false,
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
  if (options.settle === false) fixture.detectChanges();
  else await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const alert = () => el.querySelector('[role="alert"]')?.textContent?.trim();
  const google = () =>
    [...el.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Continue with Google',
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
  it('greets with the lead of the mockup, a decorative backdrop and the footer', async () => {
    const { el } = await render();
    expect(el.querySelector('section .wl-lead')?.textContent?.trim()).toBe(
      'Sign in with your Google account.',
    );
    const backdrop = el.querySelector('app-beacon-backdrop');
    expect(backdrop?.getAttribute('aria-hidden')).toBe('true');
    expect(el.querySelector('footer')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Runs on wilco Open source',
    );
  });
  it('marks the development form as development only, and names it by its heading', async () => {
    const { el } = await render();
    const form = el.querySelector('form');
    const heading = el.querySelector(`[id="${form?.getAttribute('aria-labelledby')}"]`);
    expect([
      heading?.textContent?.trim(),
      form?.querySelector('app-chip')?.textContent?.trim(),
    ]).toEqual(['Development sign-in', 'Development only']);
    expect(form?.textContent).toContain('Anyone who can open this page can sign in as anyone.');
  });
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
    const onlyGoogle = await render({ methods: { google: true, email: false, dev: false } });
    expect([
      onlyGoogle.google() !== undefined,
      onlyGoogle.el.querySelector('form') !== null,
    ]).toEqual([true, false]);
    const onlyDev = await render({ methods: { google: false, email: false, dev: true } });
    expect([onlyDev.google() !== undefined, onlyDev.el.querySelector('form') !== null]).toEqual([
      false,
      true,
    ]);
  });
  it('says it is loading the ways in while they are on their way, and shows them when they come', async () => {
    let answer: (methods: AuthMethods) => void = () => undefined;
    const held = new Promise<AuthMethods>((resolve) => {
      answer = resolve;
    });
    const { fixture, el, google, alert } = await render({ methods: () => held, settle: false });
    expect([
      el.querySelector('section [role="status"]')?.textContent?.trim(),
      google(),
      el.querySelector('form'),
      alert(),
    ]).toEqual(['Loading the ways to sign in…', undefined, null, undefined]);
    answer({ google: true, email: false, dev: true });
    await fixture.whenStable();
    expect([el.querySelector('section [role="status"]'), google() !== undefined]).toEqual([
      null,
      true,
    ]);
  });
  it('says the ways in could not be read, and reads them again on Try again', async () => {
    let calls = 0;
    const { fixture, el, client, alert, retry, google, navigate } = await render({
      methods: () =>
        Promise.resolve(++calls === 1 ? null : { google: true, email: false, dev: false }),
      refreshed: 'signedOut',
    });
    expect([alert(), retry() !== undefined, google(), el.querySelector('form')]).toEqual([
      'Something went wrong on our side. Try again in a moment.',
      true,
      undefined,
      null,
    ]);
    retry()?.click();
    await fixture.whenStable();
    expect([client.methods.mock.calls.length, alert(), retry(), google() !== undefined]).toEqual([
      2,
      undefined,
      undefined,
      true,
    ]);
    expect(navigate).not.toHaveBeenCalled();
  });
  it('keeps saying so while the ways in still cannot be read', async () => {
    const { fixture, alert, retry, store } = await render({ methods: null });
    retry()?.click();
    await fixture.whenStable();
    expect([alert(), retry() !== undefined, store.refresh.mock.calls.length]).toEqual([
      'Something went wrong on our side. Try again in a moment.',
      true,
      0,
    ]);
  });
  it('says in words that this server offers no way in', async () => {
    const { el, alert, retry } = await render({
      methods: { google: false, email: false, dev: false },
    });
    expect([
      el.querySelector('section .none')?.textContent?.trim(),
      alert(),
      retry(),
      el.querySelector('section [role="status"]'),
    ]).toEqual([
      'This server has no way to sign in turned on yet. Ask whoever runs it to turn one on.',
      undefined,
      undefined,
      null,
    ]);
  });
  it('says something went wrong when the app cannot be opened after signing in', async () => {
    const { el, navigate, submit, alert } = await render();
    navigate.mockRejectedValueOnce(new Error('Failed to fetch dynamically imported module'));
    await submit('anna@example.com', 'Anna K.');
    expect(alert()).toBe('Something went wrong on our side. Try again in a moment.');
    expect(document.activeElement).toBe(el.querySelector('[role="alert"]'));
  });
  it.each([
    [
      'not_invited',
      'This Google account has no access to this wilco. Ask an Owner or Admin to invite it.',
    ],
    [
      'domain_not_allowed',
      'This Google account has no access to this wilco. Ask an Owner or Admin to invite it.',
    ],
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
    [
      'not_invited',
      'This Google account has no access to this wilco. Ask an Owner or Admin to invite it.',
    ],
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
    expect((await render({ error: 'not_invited' })).retry()).toBeUndefined();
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
      if (action === 'devSignIn') {
        for (const [field, value] of [
          ['email', 'anna@example.com'],
          ['name', 'Anna K.'],
        ] as const) {
          const input = form?.querySelector<HTMLInputElement>(`input[name="${field}"]`);
          if (input) input.value = value;
        }
        form?.dispatchEvent(new Event('submit'));
      } else if (action === 'google') google()?.click();
      else retry()?.click();
      fixture.detectChanges();
      expect(el.querySelector('section')?.getAttribute('aria-busy')).toBe('true');
      // The pressed button says it is busy and keeps focus; the other waits, disabled.
      expect(buttons()).toEqual([
        ['Continue with Google', action !== 'google', action === 'google' ? 'true' : null],
        ['Sign in', action !== 'devSignIn', action === 'devSignIn' ? 'true' : null],
      ]);
      finish();
      await fixture.whenStable();
      expect(el.querySelector('section')?.hasAttribute('aria-busy')).toBe(false);
      expect(buttons()).toEqual([
        ['Continue with Google', false, null],
        ['Sign in', false, null],
      ]);
    },
  );
});

describe('SignInPage after an ended session', () => {
  const ENDED = 'Your session ended. Sign in to continue.';
  it('says the session ended, and goes back where the person was after signing in', async () => {
    const { el, navigate, submit } = await render({ returnUrl: '/issues/FLT-2?tab=a' });
    expect(el.querySelector('section')?.textContent).toContain(ENDED);
    await submit('anna@example.com', 'Anna K.');
    expect(navigate).toHaveBeenCalledWith('/issues/FLT-2?tab=a');
  });
  it('says nothing about a session without a way back', async () => {
    const { el } = await render();
    expect(el.querySelector('section')?.textContent).not.toContain(ENDED);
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
