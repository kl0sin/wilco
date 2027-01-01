import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { IssueListItem } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SEARCH_DEBOUNCE_MS } from '../commands/recent-issues';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { fakeClock } from '../ui/atoms/testing';
import { EpicSection } from './epic-section';
import { IssueStore } from './issue.store';
import { OFFLINE, SPRINTS, backlogItem, fleetIssue, status, type } from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const EPIC = fleetIssue({
  id: '019aa0c0-0000-7000-8000-000000000180',
  key: OFFLINE.key,
  title: OFFLINE.title,
  type: type('Epic'),
  epicColor: 'violet',
  children: { todo: 3, inProgress: 1, done: 2 },
});
const SPRINT_14 = { number: 14, name: 'Sprint 14' };
const SPRINT_15 = { number: 15, name: 'Sprint 15' };
const child = (key: string, rest: Parameters<typeof backlogItem>[1] = {}) =>
  backlogItem(key, { parent: OFFLINE, ...rest });
const page = (items: IssueListItem[], nextCursor: string | null = null) =>
  ok({ items, nextCursor });
const LIST = '/projects/FLT/issues?epic=FLT-180&limit=100';
const SEARCH = (text: string) => `/projects/FLT/issues?text=${encodeURIComponent(text)}&limit=7`;
/** The epic's issues as the API answers them: open first by rank, then done. */
const OPEN = [
  child('FLT-221', { sprint: SPRINT_15 }),
  child('FLT-214', { sprint: SPRINT_14, status: status('In progress') }),
  child('FLT-230'),
  child('FLT-219', { sprint: SPRINT_14 }),
];
const DONE = [
  child('FLT-201', { done: true, sprint: SPRINT_14 }),
  child('FLT-202', { done: true }),
];

async function render(
  routes: Record<string, Reply | readonly Reply[]> = {},
  {
    canAdd = true,
    held = {} as Record<string, Promise<void>>,
    sprints = true,
  }: { canAdd?: boolean; held?: Record<string, Promise<void>>; sprints?: boolean } = {},
) {
  const settle = Object.keys(held).length === 0;
  const server = fakeServer({
    'GET /projects/FLT/sprints': ok(SPRINTS),
    [`GET ${LIST}`]: page([...OPEN, ...DONE]),
    ...routes,
  });
  const holding = new Map(Object.entries(held));
  /** Every request as it is sent, a held one included. */
  const asked: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input).replace('/api/v1', '');
    const key = `${(init?.method ?? 'GET').toUpperCase()} ${url}`;
    asked.push(key);
    const wait = holding.get(key);
    holding.delete(key);
    await wait;
    return server.fetch(input, init);
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      // The page's store: it asks its parts to read again after a change made in a pane over the page.
      IssueStore,
    ],
  });
  await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(EpicSection);
  fixture.componentRef.setInput('epic', EPIC);
  fixture.componentRef.setInput('canAdd', canAdd);
  fixture.componentRef.setInput('sprints', sprints);
  const counted: { category: string; by: number }[] = [];
  fixture.componentInstance.counted.subscribe((change) => counted.push(change));
  if (settle) await fixture.whenStable();
  else fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim() ?? undefined;
  const sections = () =>
    [...el.querySelectorAll('.kids > h3')].map((head) => ({
      head: text(head),
      keys: [...el.querySelectorAll(`ul[aria-labelledby="${head.id}"] > li app-issue-key.key`)].map(
        (key) => text(key),
      ),
    }));
  const toasts = TestBed.inject(ToastService);
  return { fixture, el, server, text, sections, toasts, counted, asked };
}

const field = (el: HTMLElement) => el.querySelector<HTMLInputElement>('.adder input')!;
const press = (target: HTMLElement, key: string, rest: KeyboardEventInit = {}) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...rest }));
function type_(input: HTMLInputElement, value: string) {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('EpicSection: Issues in this epic', () => {
  afterEach(() => vi.restoreAllMocks());

  it('in a project with sprints off, lists the open issues under one head with no sprint word, and reads no sprints (sprints switch design)', async () => {
    // The API gives the rows of such a project no sprint.
    const plain = OPEN.map((item) => ({ ...item, sprint: null }));
    const { sections, asked, el } = await render(
      { [`GET ${LIST}`]: page([...plain, ...DONE.map((item) => ({ ...item, sprint: null }))]) },
      { sprints: false },
    );
    expect(sections()).toEqual([
      { head: 'Not done yet', keys: ['FLT-221', 'FLT-214', 'FLT-230', 'FLT-219'] },
    ]);
    expect(asked).not.toContain('GET /projects/FLT/sprints');
    expect(el.textContent).not.toMatch(/sprint|backlog/i);
  });

  it('carries its marker class, which the bundle check looks for', async () => {
    const { el } = await render();
    expect(el.classList).toContain('wl-epic-section');
  });

  it('shows the open issues by sprint in the sprints’ order, then the backlog, each in the list’s order', async () => {
    const { sections, el, text } = await render();
    expect(text(el.querySelector('h2'))).toBe('Issues in this epic');
    expect(sections()).toEqual([
      { head: 'Sprint 14, running', keys: ['FLT-214', 'FLT-219'] },
      { head: 'Sprint 15, next', keys: ['FLT-221'] },
      { head: 'Backlog, not planned yet', keys: ['FLT-230'] },
    ]);
  });

  // Issue preview plan, task 4a.2: an epic's issues are a reading place, walked as drawn.
  it('marks each row’s link as a reading place, the section its walked list', async () => {
    const { el } = await render();
    expect([
      el.hasAttribute('data-peek-list'),
      [...el.querySelectorAll<HTMLElement>('ul > li.wl-row a[data-peek]')].map(
        (link) => link.dataset['peek'],
      ),
    ]).toEqual([true, ['FLT-214', 'FLT-219', 'FLT-221', 'FLT-230']]);
  });

  // Issue preview plan, call 13: a change made in a pane over the epic's page reads its rows again, quietly, the rows staying while they are read.
  it('reads its rows again, quietly, when the page reads again for a change made in a pane over it', async () => {
    const { fixture, el, server, sections } = await render({
      [`GET ${LIST}`]: [page([...OPEN, ...DONE]), page([OPEN[0]!, OPEN[2]!, ...DONE])],
    });
    const reads = () => server.calls.filter((call) => call.path === LIST).length;
    const before = [reads(), sections()[0]?.keys.length];
    TestBed.inject(IssueStore).readsAgain.update((count) => count + 1);
    fixture.detectChanges();
    const busy = el.querySelector('[aria-busy="true"]');
    await fixture.whenStable();
    expect([before, busy, reads(), sections().flatMap((section) => section.keys)]).toEqual([
      [1, before[1]],
      null,
      2,
      ['FLT-221', 'FLT-230'],
    ]);
  });

  // A live read of the page (the stream's catch-up, or another person's change) can come while the section's first read is on its way: the quiet read that takes over reads the sprints too, so a running sprint is never called planned.
  it('names the running sprint when the page reads again during its first read', async () => {
    let release!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    const { fixture, sections, asked } = await render({}, { held: { [`GET ${LIST}`]: gate } });
    await vi.waitFor(() => expect(asked).toContain(`GET ${LIST}`));
    TestBed.inject(IssueStore).readsAgain.update((count) => count + 1);
    fixture.detectChanges();
    release();
    await fixture.whenStable();
    expect(sections().map((section) => section.head)).toEqual([
      'Sprint 14, running',
      'Sprint 15, next',
      'Backlog, not planned yet',
    ]);
  });

  it('says the issues did not load when a read that took over the first one fails', async () => {
    let release!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    // The held first read reaches the server last, so the quiet read takes the first answer.
    const { el, fixture, asked, text } = await render(
      { [`GET ${LIST}`]: [{ status: 500 }, page([...OPEN, ...DONE])] },
      { held: { [`GET ${LIST}`]: gate } },
    );
    await vi.waitFor(() => expect(asked).toContain(`GET ${LIST}`));
    TestBed.inject(IssueStore).readsAgain.update((count) => count + 1);
    fixture.detectChanges();
    await vi.waitFor(() => expect(asked.filter((each) => each === `GET ${LIST}`)).toHaveLength(2));
    release();
    await fixture.whenStable();
    expect(text(el.querySelector('.failed p'))).toBe('The issues of this epic did not load.');
  });

  it('says "planned" of an open sprint after the next one', async () => {
    const later = { ...SPRINTS.sprints[1]!, number: 16, name: 'Winter readiness' };
    const { sections } = await render({
      'GET /projects/FLT/sprints': ok({ ...SPRINTS, sprints: [...SPRINTS.sprints, later] }),
      [`GET ${LIST}`]: page([
        child('FLT-240', { sprint: { number: 16, name: 'Winter readiness' } }),
      ]),
    });
    expect(sections()).toEqual([
      { head: 'Sprint 16, Winter readiness, planned', keys: ['FLT-240'] },
    ]);
  });

  it('draws each row as the list’s row: the status glyph first, then type, key and title, with no tag and no count anywhere', async () => {
    const { el, text } = await render();
    const row = el.querySelector('ul > li.wl-row app-issue-row')!;
    expect(row.querySelector('.lead app-status-glyph')).not.toBeNull();
    expect(row.querySelector('app-type-icon')).not.toBeNull();
    expect(text(row.querySelector('a .title'))).toBe('Issue FLT-214');
    expect(el.querySelector('app-epic-tag')).toBeNull();
    // No totals: the section never says how many.
    expect(text(el)).not.toMatch(/\b[0-9]+ (issues?|open|done)\b/);
  });

  it('draws no priority in its rows, a High one included, and leaves it out of what the row says', async () => {
    const { el } = await render({
      [`GET ${LIST}`]: page([child('FLT-240', { priority: 'high', size: 'M' })]),
    });
    const row = el.querySelector('ul > li.wl-row app-issue-row')!;
    expect(row.querySelector('app-size-chip')).not.toBeNull();
    expect(row.querySelector('.priority, app-priority-glyph')).toBeNull();
    const said = (row.querySelector('a')?.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent?.replace(/\s+/g, ' ').trim());
    expect(said.join(' ')).not.toMatch(/priority/i);
    expect(said.every((words) => words !== undefined)).toBe(true);
  });

  it('holds a skeleton row for each open issue the epic counts, under a sub-head’s room, and the room of “Show what is done” when it counts done ones, while its rows are read', async () => {
    let release!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    const { el, fixture, asked } = await render({}, { held: { [`GET ${LIST}`]: gate } });
    await vi.waitFor(() => expect(asked).toContain(`GET ${LIST}`));
    fixture.detectChanges();
    // EPIC counts 3 to do, 1 in progress and 2 done.
    expect(el.querySelectorAll('.kids[aria-busy="true"] .list-row')).toHaveLength(4);
    expect(el.querySelector('.kids[aria-busy="true"] .sk-head')).not.toBeNull();
    expect(el.querySelector('.kids[aria-busy="true"] .sk-fold')).not.toBeNull();
    // Only done issues: the fold is all the card will hold, so no row's room.
    fixture.componentRef.setInput('epic', {
      ...EPIC,
      children: { todo: 0, inProgress: 0, done: 2 },
    });
    fixture.detectChanges();
    expect(el.querySelectorAll('.kids[aria-busy="true"] .list-row')).toHaveLength(0);
    expect(el.querySelector('.kids[aria-busy="true"] .sk-head')).toBeNull();
    expect(el.querySelector('.kids[aria-busy="true"] .sk-fold')).not.toBeNull();
    // Nothing done: no fold's room; an empty epic keeps one row's.
    fixture.componentRef.setInput('epic', {
      ...EPIC,
      children: { todo: 0, inProgress: 0, done: 0 },
    });
    fixture.detectChanges();
    expect(el.querySelectorAll('.kids[aria-busy="true"] .list-row')).toHaveLength(1);
    expect(el.querySelector('.kids[aria-busy="true"] .sk-fold')).toBeNull();
    // Past the cap the card says so instead of the fold.
    fixture.componentRef.setInput('epic', {
      ...EPIC,
      children: { todo: 500, inProgress: 0, done: 2 },
    });
    fixture.detectChanges();
    expect(el.querySelectorAll('.kids[aria-busy="true"] .list-row')).toHaveLength(10);
    expect(el.querySelector('.kids[aria-busy="true"] .sk-fold')).toBeNull();
    release();
    await fixture.whenStable();
  });

  it('follows the cursor until the first done row before it shows a row, so no sprint section is incomplete', async () => {
    let release!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    const { el, fixture, server, sections, asked } = await render(
      {
        [`GET ${LIST}`]: page(OPEN.slice(0, 2), 'c1'),
        [`GET ${LIST}&cursor=c1`]: page([...OPEN.slice(2), ...DONE], 'c2'),
      },
      { held: { [`GET ${LIST}&cursor=c1`]: gate } },
    );
    await vi.waitFor(() => expect(asked).toContain(`GET ${LIST}&cursor=c1`));
    fixture.detectChanges();
    expect(el.querySelectorAll('ul > li.wl-row')).toHaveLength(0);
    expect(el.querySelector('.kids[aria-busy="true"] .wl-skeleton')).not.toBeNull();
    release();
    await vi.waitFor(() => expect(sections()).toHaveLength(3));
    await fixture.whenStable();
    // Stops at the page that holds the first done row: c2 is read only for "Show more" of what is done.
    expect(
      server.calls.filter((call) => call.path.startsWith('/projects/FLT/issues')),
    ).toHaveLength(2);
  });

  it('keeps what is done folded under "Show what is done", and continues the same cursor 50 at a time', async () => {
    const { el, fixture, server, text } = await render({
      [`GET ${LIST}`]: page([...OPEN, ...DONE], 'c1'),
      'GET /projects/FLT/issues?epic=FLT-180&limit=50&cursor=c1': page([
        child('FLT-203', { done: true }),
      ]),
    });
    const fold = el.querySelector<HTMLButtonElement>('button.fold')!;
    expect([text(fold), fold.getAttribute('aria-expanded')]).toEqual([
      'Show what is done',
      'false',
    ]);
    expect(el.querySelector('.done-list')).toBeNull();
    fold.click();
    await fixture.whenStable();
    const keys = () =>
      [...el.querySelectorAll('.done-list app-issue-key.key')].map((key) => text(key));
    expect([fold.getAttribute('aria-expanded'), keys()]).toEqual(['true', ['FLT-201', 'FLT-202']]);
    expect(el.querySelector('.done-list')?.id).toBe(fold.getAttribute('aria-controls'));
    const more = [...el.querySelectorAll('button')].find((button) => text(button) === 'Show more')!;
    more.click();
    await vi.waitFor(() => expect(keys()).toEqual(['FLT-201', 'FLT-202', 'FLT-203']));
    expect(server.calls.at(-1)?.path).toBe('/projects/FLT/issues?epic=FLT-180&limit=50&cursor=c1');
    await fixture.whenStable();
    expect([...el.querySelectorAll('button')].some((button) => text(button) === 'Show more')).toBe(
      false,
    );
  });

  it('stops at 500 open issues and says so, with a link to the issue list filtered by this epic', async () => {
    const pageOf = (n: number) =>
      Array.from({ length: 100 }, (_, i) => child(`FLT-${1000 + n * 100 + i}`));
    const routes: Record<string, Reply> = { [`GET ${LIST}`]: page(pageOf(0), 'c1') };
    for (let n = 1; n < 5; n++) routes[`GET ${LIST}&cursor=c${n}`] = page(pageOf(n), `c${n + 1}`);
    const { el, server, text } = await render(routes);
    expect(el.querySelectorAll('ul > li.wl-row')).toHaveLength(500);
    expect(
      server.calls.filter((call) => call.path.startsWith('/projects/FLT/issues')),
    ).toHaveLength(5);
    const cap = el.querySelector('.cap')!;
    expect(text(cap)).toBe('Showing the first 500 open issues. The issue list has them all.');
    const link = cap.querySelector('a')!;
    expect(link.getAttribute('href')).toBe('/projects/FLT/issues?epic=FLT-180');
    expect(el.querySelector('button.fold')).toBeNull();
  });

  it('says "No issues in this epic yet." with nothing in it', async () => {
    const { el, text } = await render({ [`GET ${LIST}`]: page([]) });
    expect(text(el.querySelector('.empty'))).toBe('No issues in this epic yet.');
    expect(el.querySelector('button.fold')).toBeNull();
  });

  it('says when its issues did not load, and Try again reads them again', async () => {
    const { el, fixture, sections, text } = await render({
      [`GET ${LIST}`]: [{ status: 500 }, page(OPEN)],
    });
    expect(text(el.querySelector('.failed p'))).toBe('The issues of this epic did not load.');
    el.querySelector<HTMLButtonElement>('.failed button')!.click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(sections()).toHaveLength(3));
    expect(el.querySelector('.failed')).toBeNull();
  });

  it('Try again takes its button away and puts focus on the section’s heading, whether the read then succeeds or fails again', async () => {
    const { el, fixture, sections } = await render({
      [`GET ${LIST}`]: [{ status: 500 }, { status: 500 }, page(OPEN)],
    });
    document.body.append(el);
    const heading = el.querySelector<HTMLElement>('h2')!;
    const again = () => {
      const button = el.querySelector<HTMLButtonElement>('.failed button')!;
      button.focus();
      button.click();
    };
    again();
    await fixture.whenStable();
    // It failed again: focus stays on the failed state, never on the body.
    expect(el.querySelector('.failed')).not.toBeNull();
    expect([heading, el.querySelector('.failed button')]).toContain(document.activeElement);
    again();
    await fixture.whenStable();
    await vi.waitFor(() => expect(sections()).toHaveLength(3));
    expect(document.activeElement).toBe(heading);
    el.remove();
  });
});

describe('EpicSection: the adder', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is one writing field with the design’s words, hidden for those who may not change issues', async () => {
    const { el } = await render();
    const input = field(el);
    expect([
      input.placeholder,
      input.getAttribute('aria-label'),
      input.getAttribute('role'),
    ]).toEqual([
      'Add an issue: a new title, or find one by key or words',
      'Add an issue: a new title, or find one by key or words',
      'combobox',
    ]);
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const { el: read } = await render({}, { canAdd: false });
    expect(read.querySelector('.adder')).toBeNull();
  });

  it('under 640 draws shorter words in the field, which an input cannot wrap, and keeps its name (round 7)', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(width < 640px)',
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    try {
      const input = field((await render()).el);
      expect([input.placeholder, input.getAttribute('aria-label')]).toEqual([
        'Add an issue: title, key or words',
        'Add an issue: a new title, or find one by key or words',
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('searches the project after a pause and lists only standard issues not in this epic, nothing chosen', async () => {
    const found = [
      backlogItem('FLT-283', { title: 'Route cache keeps stale stops' }),
      backlogItem('FLT-212', { type: type('Epic'), epicColor: 'moss', title: 'Route epic' }),
      child('FLT-214', { title: 'Route photos queue' }),
    ];
    const { el, fixture, server } = await render({ [`GET ${SEARCH('route')}`]: page(found) });
    const tick = fakeClock(fixture);
    const input = field(el);
    input.focus();
    type_(input, 'route');
    await tick(SEARCH_DEBOUNCE_MS);
    await tick(0);
    expect(server.calls.at(-1)?.path).toBe(SEARCH('route'));
    const options = [...el.querySelectorAll('[role="option"]')];
    expect(options.map((option) => option.getAttribute('data-key'))).toEqual(['FLT-283', 'new']);
    expect(options.every((option) => option.getAttribute('aria-selected') === 'false')).toBe(true);
    expect(input.getAttribute('aria-activedescendant')).toBeNull();
    expect(document.activeElement).toBe(input);
  });

  it('Enter with nothing chosen creates an issue with that title in this epic: a toast without Undo, the field empty and focused', async () => {
    const made = fleetIssue({
      key: 'FLT-500',
      title: 'Retry photos on a weak signal',
      parent: OFFLINE,
    });
    const { el, fixture, server, toasts, counted, sections } = await render({
      'POST /projects/FLT/issues': { status: 201, body: made },
      [`GET ${SEARCH('Retry photos on a weak signal')}`]: page([]),
    });
    const input = field(el);
    input.focus();
    type_(input, 'Retry photos on a weak signal');
    press(input, 'Enter');
    press(input, 'Enter');
    await vi.waitFor(() => expect(toasts.message()).toBe('FLT-500 created in this epic.'));
    const posts = server.calls.filter((call) => call.method === 'POST');
    expect(posts).toHaveLength(1);
    expect(posts[0]?.body).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      title: 'Retry photos on a weak signal',
      parentId: EPIC.id,
    });
    expect(toasts.current()?.action).toBeUndefined();
    expect(counted).toEqual([{ category: 'todo', by: 1 }]);
    await fixture.whenStable();
    expect([input.value, document.activeElement]).toEqual(['', input]);
    // The rows are read again, quietly, where the server puts them.
    expect(server.calls.filter((call) => call.path === LIST)).toHaveLength(2);
    expect(sections()).toHaveLength(3);
  });

  it('ArrowDown then Enter adds the found issue: a toast with Undo, which takes it out again', async () => {
    const found = backlogItem('FLT-283', { title: 'Route cache keeps stale stops' });
    const move = '019aa0c0-0000-7000-8000-000000000777';
    const { el, fixture, server, toasts, counted } = await render({
      [`GET ${SEARCH('route')}`]: page([found]),
      'POST /projects/FLT/order': ok({
        issues: [{ key: 'FLT-283', sprint: null, parent: OFFLINE }],
        move,
      }),
      'POST /projects/FLT/undo': ok({
        key: 'FLT-283',
        status: status('To do'),
        resolution: null,
        lastChange: null,
        sprint: null,
        parent: null,
        version: 4,
      }),
    });
    const tick = fakeClock(fixture);
    const input = field(el);
    input.focus();
    type_(input, 'route');
    await tick(SEARCH_DEBOUNCE_MS);
    await tick(0);
    press(input, 'ArrowDown');
    await tick(0);
    expect(input.getAttribute('aria-activedescendant')).toBe(
      el.querySelector('[role="option"][data-key="FLT-283"]')?.id,
    );
    press(input, 'Enter');
    await vi.waitFor(() => expect(toasts.message()).toBe('FLT-283 is now in this epic.'));
    expect(server.calls.find((call) => call.method === 'POST')?.body).toEqual({
      keys: ['FLT-283'],
      parent: 'FLT-180',
    });
    expect(counted).toEqual([{ category: 'todo', by: 1 }]);
    await tick(0);
    expect([input.value, document.activeElement]).toEqual(['', input]);
    // The toast's Undo button had focus, and goes with the toast.
    input.blur();
    toasts.current()?.action?.run();
    await vi.waitFor(() => expect(toasts.message()).toBe('FLT-283 has no epic now.'));
    expect(server.calls.find((call) => call.path === '/projects/FLT/undo')).toMatchObject({
      method: 'POST',
      body: { key: 'FLT-283', move },
    });
    await tick(0);
    expect(document.activeElement).toBe(input);
    expect(counted).toEqual([
      { category: 'todo', by: 1 },
      { category: 'todo', by: -1 },
    ]);
  });

  it('Enter on a typed key with nothing chosen creates an issue with that title, as any typed text', async () => {
    const found = backlogItem('FLT-283', { title: 'Route cache keeps stale stops' });
    const made = fleetIssue({ key: 'FLT-500', title: 'flt-283', parent: OFFLINE });
    const { el, fixture, server, toasts } = await render({
      [`GET ${SEARCH('flt-283')}`]: page([found]),
      'POST /projects/FLT/issues': { status: 201, body: made },
    });
    const tick = fakeClock(fixture);
    const input = field(el);
    input.focus();
    type_(input, 'flt-283');
    await tick(SEARCH_DEBOUNCE_MS);
    await tick(0);
    expect(el.querySelector('[role="option"][data-key="FLT-283"]')).not.toBeNull();
    press(input, 'Enter');
    await vi.waitFor(() => expect(toasts.message()).toBe('FLT-500 created in this epic.'));
    const posts = server.calls.filter((call) => call.method === 'POST');
    expect(posts.map((call) => call.path)).toEqual(['/projects/FLT/issues']);
    expect(posts[0]?.body).toMatchObject({ title: 'flt-283', parentId: EPIC.id });
  });

  it('says why under the field when an add or a create is refused, and keeps the text', async () => {
    const found = backlogItem('FLT-283', { title: 'Route cache keeps stale stops' });
    const { el, fixture, server } = await render({
      [`GET ${SEARCH('FLT-283')}`]: page([found]),
      'POST /projects/FLT/order': {
        status: 403,
        body: { statusCode: 403, code: 'forbidden', message: 'Forbidden' },
      },
      'POST /projects/FLT/issues': {
        status: 409,
        body: { statusCode: 409, code: 'project_archived', message: 'Archived' },
      },
    });
    const tick = fakeClock(fixture);
    const input = field(el);
    input.focus();
    type_(input, 'FLT-283');
    await tick(SEARCH_DEBOUNCE_MS);
    await tick(0);
    press(input, 'ArrowDown');
    press(input, 'Enter');
    const note = () => el.querySelector('.adder-note')?.textContent?.trim();
    await vi.waitFor(() => expect(note()).toBe('You can no longer change issues in this project.'));
    expect(input.value).toBe('FLT-283');
    type_(input, 'A'.repeat(256));
    press(input, 'Enter');
    await tick(0);
    expect(note()).toBe('A title has at most 255 characters.');
    expect(server.calls.filter((call) => call.path === '/projects/FLT/issues')).toHaveLength(0);
    type_(input, 'Retry photos');
    press(input, 'Enter');
    await vi.waitFor(() => expect(note()).toBe('This project is archived.'));
    expect([input.value, document.activeElement]).toEqual(['Retry photos', input]);
  });

  it('a press on a found issue adds it, and the field keeps focus', async () => {
    const found = backlogItem('FLT-283', { title: 'Route cache keeps stale stops' });
    const { el, fixture, server, toasts } = await render({
      [`GET ${SEARCH('route')}`]: page([found]),
      'POST /projects/FLT/order': ok({
        issues: [{ key: 'FLT-283', sprint: null, parent: OFFLINE }],
        move: null,
      }),
    });
    const tick = fakeClock(fixture);
    const input = field(el);
    input.focus();
    type_(input, 'route');
    await tick(SEARCH_DEBOUNCE_MS);
    await tick(0);
    const option = el.querySelector<HTMLElement>('[role="option"][data-key="FLT-283"] .title')!;
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    option.dispatchEvent(down);
    option.click();
    await vi.waitFor(() => expect(toasts.message()).toBe('FLT-283 is now in this epic.'));
    expect([down.defaultPrevented, document.activeElement]).toEqual([true, input]);
    expect(server.calls.find((call) => call.method === 'POST')?.body).toEqual({
      keys: ['FLT-283'],
      parent: 'FLT-180',
    });
  });

  it('Escape empties the field and its list', async () => {
    const { el, fixture } = await render({ [`GET ${SEARCH('route')}`]: page([]) });
    const input = field(el);
    input.focus();
    type_(input, 'route');
    await fixture.whenStable();
    press(input, 'Escape');
    await fixture.whenStable();
    expect([input.value, el.querySelectorAll('[role="option"]').length]).toEqual(['', 0]);
  });
});
