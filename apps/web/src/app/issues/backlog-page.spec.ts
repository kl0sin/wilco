import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { IssueListItem, SprintList } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { BacklogPage } from './backlog-page';
import { backlogItem, FLEET, fleetIssue, SPRINTS } from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const page = (items: IssueListItem[], nextCursor: string | null = null) =>
  ok({ items, nextCursor });
const BACKLOG = 'GET /projects/FLT/issues?sprint=backlog';
const READY: Record<string, Reply | readonly Reply[]> = {
  'GET /projects/FLT': ok(FLEET),
  'GET /projects/FLT/sprints': ok(SPRINTS),
  [BACKLOG]: page([
    backlogItem('FLT-529', { title: 'Sync stalls when the device clock changes' }),
    backlogItem('FLT-530', { title: 'Crew switcher in the header' }),
  ]),
  'GET /projects/FLT/issues?sprint=14&limit=100': page([
    backlogItem('FLT-501', { title: 'Offline queue for proof-of-delivery photos' }),
    backlogItem('FLT-503', { title: 'Store photos in the app’s private folder', done: true }),
  ]),
  'GET /projects/FLT/issues?sprint=15&limit=100': page([]),
};

/** An answer the spec lets through when it chooses. */
function gate(): { promise: Promise<void>; open: () => void } {
  let open = () => undefined as void;
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
}

async function render(
  routes: Record<string, Reply | readonly Reply[]> = {},
  { held = {}, settle = true }: { held?: Record<string, Promise<void>>; settle?: boolean } = {},
) {
  const server = fakeServer({ ...READY, ...routes });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    await held[`${(init?.method ?? 'GET').toUpperCase()} ${url.replace('/api/v1', '')}`];
    return server.fetch(input, init);
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(BacklogPage);
  fixture.componentRef.setInput('key', 'FLT');
  if (settle) await fixture.whenStable();
  else fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
  const list = (heading: string) => {
    const id = [...el.querySelectorAll('h2, h3')].find((h) => text(h) === heading)?.id;
    return id ? el.querySelector(`ul[aria-labelledby="${id}"]`) : null;
  };
  const keys = (heading: string) =>
    [...(list(heading)?.querySelectorAll('li a') ?? [])].map((link) =>
      text(link.querySelector('app-issue-key')),
    );
  const field = () =>
    el.querySelector<HTMLInputElement>('input[aria-label="Add an issue, press Enter"]');
  const add = async (title: string) => {
    const input = field() as HTMLInputElement;
    input.value = title;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await fixture.whenStable();
  };
  return { fixture, el, server, text, list, keys, field, add };
}

describe('BacklogPage', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows the backlog and the sprints of the project in two panes, under the one heading', async () => {
    const { el, text, keys } = await render();
    expect([...el.querySelectorAll('h1')].map(text)).toEqual(['Backlog']);
    expect([...el.querySelectorAll('h2')].map(text)).toEqual(['Backlog', 'Sprints']);
    expect([...el.querySelectorAll('h3')].map(text)).toEqual(['Sprint 14', 'Sprint 15']);
    expect(keys('Backlog')).toEqual(['FLT-529', 'FLT-530']);
    expect(keys('Sprint 14')).toEqual(['FLT-501', 'FLT-503']);
    expect(text(el.querySelector('.lead p'))).toBe('Your order: what is on top is worked on next.');
    // The rows are wave C's, without a status (plan decision 28).
    expect(el.querySelector('app-issue-row .status')).toBeNull();
  });

  it('names each pane and each list by its heading, and skips to the sprints from the first link', async () => {
    const { el, text, list } = await render();
    for (const heading of ['Backlog', 'Sprint 14', 'Sprint 15']) {
      const named = list(heading) ?? el.querySelector(`section[aria-labelledby]`);
      expect(named).not.toBeNull();
    }
    const panes = [...el.querySelectorAll('section.pane')];
    expect(
      panes.map((pane) =>
        text(document.getElementById(pane.getAttribute('aria-labelledby') ?? '')),
      ),
    ).toEqual(['Backlog', 'Sprints']);
    const skip = el.querySelector('section.pane a.skip') as HTMLAnchorElement;
    expect(text(skip)).toBe('Skip to sprints');
    // Its address is this page's, so a middle click or Copy link keeps to the backlog (the base is /).
    expect(skip.getAttribute('href')).toBe('/projects/FLT/backlog#wl-sprints-pane');
    // Out of sight through the one visually hidden rule until it has focus (design system 3.3).
    expect([...skip.classList]).toEqual(
      expect.arrayContaining(['tw:sr-only', 'tw:focus:not-sr-only']),
    );
    skip.click();
    expect(document.activeElement?.textContent?.trim()).toBe('Sprints');
  });

  it('shows the loading shape, then the page, without a skeleton flash for a fast answer', async () => {
    const late = gate();
    const { el, fixture } = await render({}, { held: { [BACKLOG]: late.promise }, settle: false });
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    expect(el.querySelector('[role="status"]')?.textContent).toContain('Loading the backlog…');
    expect(el.querySelectorAll('.wl-skeleton').length).toBeGreaterThan(0);
    // The skeleton waits --delay-busy before it shows (motion.css), so a quick answer flashes nothing.
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Backlog');
    late.open();
    await fixture.whenStable();
    expect(el.querySelector('.wl-skeleton')).toBeNull();
    expect(el.querySelectorAll('ul[aria-labelledby] li').length).toBe(4);
  });

  it('says the backlog could not be loaded and loads again on Try again', async () => {
    const { el, fixture, keys } = await render({
      'GET /projects/FLT/sprints': [{ status: 500, body: '' }, ok(SPRINTS)],
    });
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'The backlog could not be loaded.',
    );
    const again = [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Try again',
    );
    again?.click();
    await fixture.whenStable();
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(keys('Backlog')).toEqual(['FLT-529', 'FLT-530']);
  });

  it('says when the project is not there, with the way back to all projects', async () => {
    const { el, text } = await render({
      'GET /projects/FLT': {
        status: 404,
        body: { statusCode: 404, code: 'project_not_found', message: 'Project not found' },
      },
    });
    expect(text(el.querySelector('h1'))).toBe('Project not found');
    expect(el.querySelector('a[href="/"]')?.textContent?.trim()).toBe('All projects');
    expect(el.querySelector('input')).toBeNull();
  });

  it('says Nothing waiting with the sentence whole, and tells a Viewer who can add one', async () => {
    const { el, text } = await render({ [BACKLOG]: page([]) });
    expect(text(el.querySelector('.empty'))).toBe('Nothing waiting. Add an issue above.');
    expect(el.querySelector('ul[aria-labelledby="wl-backlog-pane"]')).toBeNull();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const viewer = await render({
      'GET /projects/FLT': ok({ ...FLEET, role: 'Viewer' }),
      [BACKLOG]: page([]),
    });
    expect(viewer.text(viewer.el.querySelector('.empty'))).toBe(
      'Nothing waiting. Ask a project Admin or Member to add the first issue.',
    );
  });

  it('says No sprint planned when the project has no open sprint, and tells a Viewer and an archived project who plans', async () => {
    const none = {
      'GET /projects/FLT/sprints': ok({ ...SPRINTS, sprints: [] } satisfies SprintList),
    };
    const { el, text } = await render(none);
    // The planner's sentence comes with its Plan a sprint button (plan Task 14), never without it.
    expect(text(el.querySelector('.no-sprint'))).toBe('No sprint planned');
    expect(el.querySelectorAll('h3').length).toBe(1);
    for (const project of [
      { ...FLEET, role: 'Viewer' as const },
      { ...FLEET, archivedAt: '2026-11-20T09:00:00.000Z' },
    ]) {
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
      const reader = await render({ ...none, 'GET /projects/FLT': ok(project) });
      expect(reader.text(reader.el.querySelector('.no-sprint'))).toBe(
        'No sprint planned Ask a project Admin or Member to plan one.',
      );
    }
  });

  it('shows no quick-add to a Viewer, nor in an archived project, which says it is read-only', async () => {
    const viewer = await render({ 'GET /projects/FLT': ok({ ...FLEET, role: 'Viewer' }) });
    expect(viewer.field()).toBeNull();
    expect(viewer.el.querySelectorAll('ul li').length).toBe(4);
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const archived = await render({
      'GET /projects/FLT': ok({ ...FLEET, archivedAt: '2026-11-20T09:00:00.000Z' }),
    });
    expect(archived.field()).toBeNull();
    expect(archived.text(archived.el.querySelector('app-banner'))).toContain(
      'Fleet is archived. It is read-only.',
    );
  });

  it('adds an issue from the field, says Added FLT-7 with a link to it, and keeps an in-flight add from repeating', async () => {
    const created = fleetIssue({
      id: '019aa0c0-0000-7000-8000-000000000999',
      key: 'FLT-7',
      title: 'Dark map style',
    });
    const late = gate();
    const { el, fixture, server, keys, field } = await render(
      { 'POST /projects/FLT/issues': { status: 201, body: created } },
      { held: { 'POST /projects/FLT/issues': late.promise } },
    );
    const input = field() as HTMLInputElement;
    input.value = 'Dark map style';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    late.open();
    await fixture.whenStable();
    expect(server.calls.filter((call) => call.method === 'POST').length).toBe(1);
    const said = el.querySelector('app-quick-add [role="status"]');
    expect(said?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Added FLT-7.');
    expect(said?.querySelector('a')?.getAttribute('href')).toBe('/issues/FLT-7');
    expect(input.value).toBe('');
    expect(keys('Backlog')).toEqual(['FLT-529', 'FLT-530', 'FLT-7']);
  });

  it('says a refused add as a toast and keeps the title', async () => {
    const { field, add } = await render({ 'POST /projects/FLT/issues': 'offline' });
    await add('Dark map style');
    expect(TestBed.inject(ToastService).message()).toBe(
      'The issue was not added. Press Enter to try again.',
    );
    expect(field()?.value).toBe('Dark map style');
  });

  it('says an add refused for an archived project, and puts focus on the heading when the quick-add goes with it', async () => {
    const { el, field, add } = await render({
      'POST /projects/FLT/issues': {
        status: 409,
        body: { statusCode: 409, code: 'project_archived', message: 'x' },
      },
      'GET /projects/FLT': [ok(FLEET), ok({ ...FLEET, archivedAt: '2026-11-21T10:00:00.000Z' })],
    });
    field()?.focus();
    await add('Dark map style');
    expect(TestBed.inject(ToastService).message()).toBe('This project is archived.');
    expect(field()).toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(el.querySelector('h1')));
  });

  it("shows a refused move's sentence as a toast and the page as the server has it", async () => {
    const { fixture, keys } = await render({
      'POST /projects/FLT/order': {
        status: 409,
        body: { statusCode: 409, code: 'sprint_ended', message: 'x' },
      },
      [BACKLOG]: [
        page([backlogItem('FLT-529'), backlogItem('FLT-530')]),
        page([backlogItem('FLT-530')]),
      ],
    });
    const outcome = await fixture.componentInstance.move(['FLT-529'], 15, { at: 'top' });
    await fixture.whenStable();
    expect(outcome).toEqual({ ok: false, reason: 'gone' });
    expect(TestBed.inject(ToastService).message()).toBe(
      'The backlog changed meanwhile. It was loaded again.',
    );
    expect(keys('Backlog')).toEqual(['FLT-530']);
  });

  it('says nothing for a move that landed', async () => {
    const { fixture } = await render({ 'POST /projects/FLT/order': ok({ issues: [] }) });
    expect(
      await fixture.componentInstance.move(['FLT-530'], 'backlog', { before: 'FLT-529' }),
    ).toEqual({ ok: true });
    expect(TestBed.inject(ToastService).message()).toBeNull();
  });
});
