import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { HistoryEntry } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { ToastService } from '../parts/toast.service';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { IssuePage } from './issue-page';
import { IssueStore } from './issue.store';
import { FLEET, fleetIssue } from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const PIOTR_REF = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };
const issue = fleetIssue({
  description: '# Steps\n\n1. Sign in on a tablet',
  assignee: PIOTR_REF,
  priority: 'high',
  size: 'M',
  labels: ['auth', 'tablet'],
});
const created: HistoryEntry = {
  requestId: '019aa0c0-0000-7000-8000-000000000600',
  occurredAt: '2026-11-10T09:00:00.000Z',
  actor: { id: ANNA.user.id, name: 'Anna K.', image: null },
  via: 'web',
  changes: [
    { kind: 'created', field: null, oldId: null, newId: null, oldDisplay: null, newDisplay: null },
  ],
};
const titled: HistoryEntry = {
  ...created,
  requestId: '019aa0c0-0000-7000-8000-000000000601',
  occurredAt: '2026-11-12T09:00:00.000Z',
  changes: [
    {
      kind: 'field_changed',
      field: 'title',
      oldId: null,
      newId: null,
      oldDisplay: 'Sign-in loop',
      newDisplay: issue.title,
    },
  ],
};
const token = fleetIssue({
  id: '019aa0c0-0000-7000-8000-000000000501',
  key: 'FLT-450',
  title: 'Token expiry on a cold start',
});
const tokenRoutes = {
  'GET /issues/FLT-450': ok(token),
  'GET /issues/FLT-450/history': ok({ items: [created], nextCursor: null }),
};
const failure: Reply = { status: 500, body: '' };

/** An answer the spec lets through when it chooses. */
function gate(): { promise: Promise<void>; open: () => void } {
  let open = () => undefined as void;
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
}

async function render(
  routes: Record<string, Reply | readonly Reply[]> = {},
  {
    held = {},
    settle = true,
    handleError,
  }: {
    held?: Record<string, Promise<void>>;
    settle?: boolean;
    handleError?: (error: unknown) => void;
  } = {},
) {
  const server = fakeServer({
    'GET /issues/FLT-449': ok(issue),
    'GET /projects/FLT': ok(FLEET),
    'GET /issues/FLT-449/history': ok({ items: [titled], nextCursor: 'c1' }),
    'GET /issues/FLT-449/history?cursor=c1': ok({ items: [created], nextCursor: null }),
    ...routes,
  });
  // Holds only the first request for each held key, so a later one for the same address answers at once.
  const holding = new Map(Object.entries(held));
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const key = `${(init?.method ?? 'GET').toUpperCase()} ${url.replace('/api/v1', '')}`;
    const wait = holding.get(key);
    holding.delete(key);
    await wait;
    return server.fetch(input, init);
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } },
      ...(handleError ? [{ provide: ErrorHandler, useValue: { handleError } }] : []),
    ],
  });
  await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(IssuePage);
  fixture.componentRef.setInput('key', 'FLT-449');
  if (settle) await fixture.whenStable();
  else fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
  const lines = () => [...el.querySelectorAll('ol[aria-label="Activity"] .line')].map(text);
  const earlier = () =>
    [...el.querySelectorAll('button')].find((button) => text(button) === 'Show earlier changes');
  /** Opens another issue and waits until it shows, while other answers may still be held. */
  const open = async (key: string, title: string) => {
    fixture.componentRef.setInput('key', key);
    await vi.waitFor(() => expect(text(el.querySelector('h1'))).toBe(title));
  };
  return { fixture, el, server, text, lines, earlier, open };
}

describe('IssuePage', () => {
  afterEach(() => vi.restoreAllMocks());
  it('shows the key, the title, the status, the assignee and the description', async () => {
    const { el, text } = await render();
    expect([
      text(el.querySelector('app-issue-key')),
      text(el.querySelector('h1')),
      text(el.querySelector('.prose h1')),
    ]).toEqual(['FLT-449', 'Sign-in loop with single sign-on', 'Steps']);
    expect(el.textContent?.replace(/\s+/g, ' ')).toContain('Assigned to Piotr');
  });
  it('lists the details in the rail', async () => {
    const { el, text } = await render();
    const terms = [...el.querySelectorAll('dt')].map((term) => [
      text(term),
      text(term.nextElementSibling),
    ]);
    expect(terms).toEqual([
      ['Status', 'To do'],
      ['Assignee', 'Piotr'],
      ['Reporter', 'Anna K.'],
      ['Type', 'Bug'],
      ['Priority', 'High'],
      ['Size', 'M'],
      ['Labels', 'auth, tablet'],
      ['Created', 'Tue 10 Nov'],
    ]);
  });
  it('shows the activity newest first, and earlier changes on request', async () => {
    const { fixture, lines, earlier } = await render();
    expect(lines()).toEqual([
      'changed the title from “Sign-in loop” to “Sign-in loop with single sign-on”',
    ]);
    earlier()?.click();
    await fixture.whenStable();
    expect(lines()).toEqual([
      'changed the title from “Sign-in loop” to “Sign-in loop with single sign-on”',
      'created this issue',
    ]);
    expect(earlier()).toBeUndefined();
  });
  it('says when the issue is not there', async () => {
    const { el, text } = await render({
      'GET /issues/FLT-449': {
        status: 404,
        body: { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' },
      },
    });
    expect(text(el.querySelector('h1'))).toBe('Issue not found');
  });
  it('shows a description marked cannot nest as text, and the rest of the page, without an error', async () => {
    const handleError = vi.fn();
    const deep = '>'.repeat(3000) + ' x';
    const { el, text } = await render(
      { 'GET /issues/FLT-449': ok({ ...issue, description: deep }) },
      { handleError },
    );
    expect([
      handleError.mock.calls,
      text(el.querySelector('h1')),
      el.querySelector('.prose p')?.textContent,
      [...el.querySelectorAll('dt')].length,
    ]).toEqual([[], 'Sign-in loop with single sign-on', deep, 8]);
  });
  it('keeps the failure toast while a retry of earlier changes is on its way', async () => {
    const { fixture, earlier } = await render({
      'GET /issues/FLT-449/history?cursor=c1': [
        failure,
        ok({ items: [created], nextCursor: null }),
      ],
    });
    const toasts = TestBed.inject(ToastService);
    earlier()?.click();
    await fixture.whenStable();
    const late = gate();
    const answer = vi.mocked(globalThis.fetch).getMockImplementation();
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      await late.promise;
      return answer!(input, init);
    });
    earlier()?.click();
    earlier()?.click();
    await new Promise((resolve) => setTimeout(resolve));
    expect(toasts.message()).toBe('Earlier changes could not be loaded. Try again.');
    late.open();
    await fixture.whenStable();
    expect(toasts.message()).toBeNull();
  });
  it('says nothing is described, and that the details are empty, when they are', async () => {
    const { el, text } = await render({ 'GET /issues/FLT-449': ok(fleetIssue()) });
    expect([
      text(el.querySelector('section.card p')),
      el.querySelector('.prose'),
      el.textContent?.replace(/\s+/g, ' ').includes('Assigned to Unassigned'),
      [...el.querySelectorAll('dd')].map(text).slice(5, 7),
    ]).toEqual(['No description.', null, true, ['None', 'None']]);
  });
  it('says the issue could not be loaded when its project or history fails, under a heading', async () => {
    for (const broken of ['GET /projects/FLT', 'GET /issues/FLT-449/history']) {
      TestBed.resetTestingModule();
      const { el, text } = await render({ [broken]: failure });
      expect([text(el.querySelector('h1')), text(el.querySelector('[role="alert"]'))]).toEqual([
        'FLT-449',
        'The issue could not be loaded. Reload the page to try again.',
      ]);
      vi.restoreAllMocks();
    }
  });
  it('shows a heading and says it is loading until the issue is there', async () => {
    const late = gate();
    const { el, fixture, text } = await render(
      {},
      { held: { 'GET /issues/FLT-449': late.promise }, settle: false },
    );
    expect([text(el.querySelector('h1')), text(el.querySelector('[role="status"]'))]).toEqual([
      'FLT-449',
      'Loading the issue…',
    ]);
    late.open();
    await fixture.whenStable();
    expect(text(el.querySelector('h1'))).toBe('Sign-in loop with single sign-on');
  });
  it('shows the issue it moved to, not a late answer for the one it left', async () => {
    const late = gate();
    const { fixture, el, text, lines, open } = await render(tokenRoutes, {
      held: { 'GET /issues/FLT-449/history': late.promise },
      settle: false,
    });
    await open('FLT-450', 'Token expiry on a cold start');
    late.open();
    await fixture.whenStable();
    expect([text(el.querySelector('h1')), lines()]).toEqual([
      'Token expiry on a cold start',
      ['created this issue'],
    ]);
  });
  it('lets go of the issue it left while the next one loads', async () => {
    const late = gate();
    const { fixture } = await render(tokenRoutes, {
      held: { 'GET /issues/FLT-450': late.promise },
    });
    const store = fixture.debugElement.injector.get(IssueStore);
    fixture.componentRef.setInput('key', 'FLT-450');
    fixture.detectChanges();
    expect([store.issue(), store.project(), store.history(), store.historyCursor()]).toEqual([
      null,
      null,
      [],
      null,
    ]);
    late.open();
    await fixture.whenStable();
    expect(store.issue()?.key).toBe('FLT-450');
  });
  it('does not call the issue it moved to missing when the one it left answers late that it is gone', async () => {
    const late = gate();
    const { fixture, el, text, open } = await render(
      {
        ...tokenRoutes,
        'GET /issues/FLT-449': {
          status: 404,
          body: { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' },
        },
      },
      { held: { 'GET /issues/FLT-449': late.promise }, settle: false },
    );
    await open('FLT-450', 'Token expiry on a cold start');
    late.open();
    await fixture.whenStable();
    expect(text(el.querySelector('h1'))).toBe('Token expiry on a cold start');
  });
  it('shows the issue it came back to as it is now, not the first answer that arrived late', async () => {
    const late = gate();
    const { fixture, el, text, open } = await render(
      {
        ...tokenRoutes,
        // In the order the server answers: the second request first, then the held first one.
        'GET /issues/FLT-449': [ok(issue), ok({ ...issue, title: 'Old title' })],
      },
      { held: { 'GET /issues/FLT-449': late.promise }, settle: false },
    );
    await open('FLT-450', 'Token expiry on a cold start');
    await open('FLT-449', 'Sign-in loop with single sign-on');
    late.open();
    await fixture.whenStable();
    expect(text(el.querySelector('h1'))).toBe('Sign-in loop with single sign-on');
  });
  it('leaves earlier changes of the issue it left out, and pages the new one', async () => {
    const late = gate();
    const { fixture, lines, earlier, open } = await render(
      {
        'GET /issues/FLT-450': ok(token),
        'GET /issues/FLT-450/history': ok({ items: [titled], nextCursor: 'c2' }),
        'GET /issues/FLT-450/history?cursor=c2': ok({ items: [created], nextCursor: null }),
      },
      { held: { 'GET /issues/FLT-449/history?cursor=c1': late.promise } },
    );
    earlier()?.click();
    await open('FLT-450', 'Token expiry on a cold start');
    earlier()?.click();
    late.open();
    await fixture.whenStable();
    expect(lines()).toEqual([
      'changed the title from “Sign-in loop” to “Sign-in loop with single sign-on”',
      'created this issue',
    ]);
  });
  it('asks for earlier changes once, however often the button is pressed', async () => {
    const { fixture, server, earlier } = await render();
    earlier()?.click();
    earlier()?.click();
    await fixture.whenStable();
    expect(server.calls.filter((call) => call.path.endsWith('?cursor=c1'))).toHaveLength(1);
  });
  it('says when earlier changes could not be loaded, and takes it back once a retry worked', async () => {
    const { fixture, lines, earlier } = await render({
      'GET /issues/FLT-449/history?cursor=c1': [
        failure,
        ok({ items: [created], nextCursor: null }),
      ],
    });
    const toasts = TestBed.inject(ToastService);
    earlier()?.click();
    await fixture.whenStable();
    expect(toasts.message()).toBe('Earlier changes could not be loaded. Try again.');
    earlier()?.click();
    await fixture.whenStable();
    expect([toasts.message(), lines().length]).toEqual([null, 2]);
  });
  it('asks for the issue, its project and its history by encoded key', async () => {
    const { fixture, server } = await render({ 'GET /issues/A%2FB-1': ok(issue) });
    fixture.componentRef.setInput('key', 'A/B-1');
    await fixture.whenStable();
    expect(server.calls.map((call) => call.path).slice(-3)).toEqual([
      '/issues/A%2FB-1',
      '/projects/FLT',
      '/issues/A%2FB-1/history',
    ]);
  });
});
