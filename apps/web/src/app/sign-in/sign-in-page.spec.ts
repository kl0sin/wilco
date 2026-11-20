import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import type { AuthMethods } from '@wilco/contracts';
import { SessionClient, type DevSignInResult } from '../session/session.client';
import { SessionStore, type SessionStatus } from '../session/session.store';
import { LEAVE_APP, SignInPage } from './sign-in-page';

async function render(
  options: {
    methods?: AuthMethods;
    error?: string;
    dev?: DevSignInResult;
    /** The session status a refresh ends in. */
    refreshed?: SessionStatus;
  } = {},
) {
  const client = {
    methods: () => Promise.resolve(options.methods ?? { google: true, dev: true }),
    devSignIn: vi.fn(() => Promise.resolve(options.dev ?? 'ok')),
    googleUrl: vi.fn(() => Promise.resolve('https://accounts.example.com/start')),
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
            queryParamMap: convertToParamMap(options.error ? { error: options.error } : {}),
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
  it('says why a development sign-in was refused and stays', async () => {
    const { alert, navigate, submit } = await render({ dev: 'domain_not_allowed' });
    await submit('tom@example.net', 'Tom R.');
    expect(alert()).toBe('This account is not from an allowed domain.');
    expect(navigate).not.toHaveBeenCalled();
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
  it('clears the sentence when the try finds nobody signed in', async () => {
    const { fixture, alert, navigate, retry } = await render({
      error: 'server_error',
      refreshed: 'signedOut',
    });
    retry()?.click();
    await fixture.whenStable();
    expect([alert(), retry(), navigate.mock.calls.length]).toEqual([undefined, undefined, 0]);
  });
});
