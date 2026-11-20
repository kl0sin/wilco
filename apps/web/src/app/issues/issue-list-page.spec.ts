import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { IssueListItem } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { ToastService } from '../parts/toast.service';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { IssueListPage } from './issue-list-page';
import { FLEET, fleetIssue, listItem, status, type } from './testing';

const PIOTR_REF = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };
const loop = listItem(
  fleetIssue({ priority: 'high', size: 'M', assignee: PIOTR_REF, status: status('In progress') }),
);
const token = listItem(
  fleetIssue({
    id: '019aa0c0-0000-7000-8000-000000000501',
    key: 'FLT-450',
    title: 'Token expiry on a cold start',
    status: status('Done'),
  }),
);
const crew = fleetIssue({
  id: '019aa0c0-0000-7000-8000-000000000502',
  key: 'FLT-451',
  title: 'Crew switcher in the header',
  type: type('Task'),
});
const page = (items: IssueListItem[], nextCursor: string | null = null): Reply => ({
  status: 200,
  body: { items, nextCursor },
});

async function render(routes: Record<string, Reply | readonly Reply[]>) {
  const server = fakeServer({ 'GET /projects/FLT': { status: 200, body: FLEET }, ...routes });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(IssueListPage);
  fixture.componentRef.setInput('key', 'FLT');
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const field = () =>
    el.querySelector<HTMLInputElement>(
      'input[aria-label="Add an issue, press Enter"]',
    ) as HTMLInputElement;
  const rows = () =>
    [...el.querySelectorAll('ul[aria-label="Issues"] > li')].map((row) =>
      row.textContent?.replace(/\s+/g, ' ').trim(),
    );
  const add = async (title: string) => {
    field().value = title;
    field().dispatchEvent(new Event('input'));
    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await fixture.whenStable();
  };
  const posts = () =>
    server.calls
      .filter((call) => call.method === 'POST')
      .map((call) => call.body as { id: string; title: string });
  return { fixture, el, field, rows, add, posts };
}

describe('IssueListPage', () => {
  afterEach(() => vi.restoreAllMocks());
  it('shows one row per issue with its type, key, title, status, priority, size and assignee', async () => {
    const { el, rows } = await render({ 'GET /projects/FLT/issues': page([loop, token]) });
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Fleet');
    expect(rows()).toEqual([
      'FLT-449 Sign-in loop with single sign-on In progress M',
      'FLT-450 Token expiry on a cold start Done',
    ]);
    const [first, second] = [...el.querySelectorAll('ul[aria-label="Issues"] > li')];
    expect(first?.querySelector('a')?.getAttribute('href')).toBe('/issues/FLT-449');
    expect(
      ['[aria-label="Bug"]', '[aria-label="High priority"]', 'app-face[aria-label="Piotr"]'].map(
        (selector) => first?.querySelector(selector) !== null,
      ),
    ).toEqual([true, true, true]);
    expect(second?.querySelector('app-priority-glyph svg')).toBeNull();
  });
  it('offers the next page', async () => {
    const { el, fixture, rows } = await render({
      'GET /projects/FLT/issues': page([loop], 'b2s'),
      'GET /projects/FLT/issues?cursor=b2s': page([token]),
    });
    const more = () =>
      [...el.querySelectorAll('button')].find(
        (button) => button.textContent?.trim() === 'Show more',
      );
    more()?.click();
    await fixture.whenStable();
    expect([rows().length, more()]).toEqual([2, undefined]);
  });
  it('asks for the next page once, however often "Show more" is pressed', async () => {
    const { el, fixture } = await render({
      'GET /projects/FLT/issues': page([loop], 'b2s'),
      'GET /projects/FLT/issues?cursor=b2s': page([token]),
    });
    const more = [...el.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Show more',
    );
    more?.click();
    more?.click();
    await fixture.whenStable();
    const fetches = vi.mocked(globalThis.fetch).mock.calls.map(([url]) => String(url));
    expect(fetches.filter((url) => url.endsWith('?cursor=b2s'))).toHaveLength(1);
  });
  it('adds an issue with Enter and shows it at once, in front of the done ones', async () => {
    const { el, field, rows, add, posts } = await render({
      'GET /projects/FLT/issues': page([loop, token]),
      'POST /projects/FLT/issues': { status: 201, body: crew },
    });
    await add('Crew switcher in the header');
    expect(posts()).toEqual([
      {
        id: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-7/),
        title: 'Crew switcher in the header',
      },
    ]);
    expect(rows()).toEqual([
      'FLT-449 Sign-in loop with single sign-on In progress M',
      'FLT-451 Crew switcher in the header To do',
      'FLT-450 Token expiry on a cold start Done',
    ]);
    expect([field().value, el.querySelector('[role="status"]')?.textContent?.trim()]).toEqual([
      '',
      'Added FLT-451.',
    ]);
  });
  it('sends one create when Enter is pressed again while the first is on its way', async () => {
    const { fixture, field, posts } = await render({
      'GET /projects/FLT/issues': page([]),
      'POST /projects/FLT/issues': { status: 201, body: crew },
    });
    field().value = 'Crew switcher in the header';
    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await fixture.whenStable();
    expect(posts()).toHaveLength(1);
  });
  it('sends the same id again when the first try failed', async () => {
    const { field, add, posts } = await render({
      'GET /projects/FLT/issues': page([]),
      'POST /projects/FLT/issues': ['offline', { status: 201, body: crew }],
    });
    await add('Crew switcher in the header');
    expect([TestBed.inject(ToastService).message(), field().value]).toEqual([
      'The issue was not added. Press Enter to try again.',
      'Crew switcher in the header',
    ]);
    await add('Crew switcher in the header');
    await add('Keyboard shortcuts on the board');
    const [first, second, third] = posts();
    expect([second?.id, field().value]).toEqual([first?.id, '']);
    expect(third?.id).not.toBe(first?.id);
  });
  it.each([
    [page([]), 'No issues yet. Add the first one above.'],
    [{ status: 500, body: '' }, 'The issues could not be loaded. Reload the page to try again.'],
  ] as const)('says when there is nothing to show', async (reply, sentence) => {
    expect((await render({ 'GET /projects/FLT/issues': reply })).el.textContent).toContain(
      sentence,
    );
  });
  it('says when the project is not there', async () => {
    const notFound = {
      status: 404,
      body: { statusCode: 404, code: 'project_not_found', message: 'Project not found' },
    };
    const { el } = await render({
      'GET /projects/FLT': notFound,
      'GET /projects/FLT/issues': notFound,
    });
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Project not found');
  });
});
