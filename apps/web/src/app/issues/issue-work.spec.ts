import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { Dialog, type DialogConfig } from '@angular/cdk/dialog';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import type { Issue, Me } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { IdeaPageState } from '../ideas/idea-page-state';
import { IDEA_PEOPLE, IDEA_PROJECT, ideaIssue, ideaState, pageBoard } from '../ideas/page-testing';
import { FOOT_LINES } from '../session/for-you.client';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { NOW } from '../ui/format/now';
import { keepDraft } from '../session/drafts';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { ToastService } from '../toasts/toast.service';
import { IssueStore } from './issue.store';
import { IssueEditor } from './issue-editor';
import { IssueWork, type IssueHolder } from './issue-work';
import type { IssueSeed } from '../commands/issue-seed';
import { FLEET, PEOPLE, fleetIssue, issueLink } from './testing';
import type { NewIssueData } from './new-issue';
import type { Editor } from '@tiptap/core';
import { DescriptionEditor } from './description-editor';
import { DESCRIPTION_EDITOR } from './description-field';
import { CODE_PROJECT, CODE_PROJECT_ENVIRONMENTS, DSP_221_WHERE } from '../code/testing';
import { fakeClock } from '../ui/atoms/testing';
import { AttachmentsStore } from '../attachments/attachments.store';
import { FakeXhr, provideFakeXhr } from '../attachments/testing';
import { fakeLive } from '../live/testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const PAGE = fleetIssue({ description: 'Sign in on a tablet.' });
const PANE = fleetIssue({
  id: '019aa0c0-0000-7000-8000-000000000501',
  key: 'FLT-450',
  title: 'Token expiry on a cold start',
});
const routesOf = (issue: Issue): Record<string, Reply | readonly Reply[]> => ({
  [`GET /issues/${issue.key}`]: ok(issue),
  [`GET /issues/${issue.key}/activity`]: ok({ items: [], nextCursor: null }),
  [`GET /issues/${issue.key}/links`]: ok({ items: [] }),
});

/** The issue page's container twice on one screen, as a preview over the page will draw it (issue preview design, "One renderer"): `first` as the page, `second` in a frame. */
@Component({
  imports: [IssueWork],
  template: `
    <main>
      <h1 class="view" i18n>Issues</h1>
      <app-issue-work
        class="first"
        [key]="first()"
        [holder]="'page'"
        (shown)="shown.push($event.key)"
      >
        <ng-template let-issue
          ><nav crumb aria-label="Breadcrumb" i18n-aria-label>{{ issue.key }}</nav></ng-template
        >
      </app-issue-work>
      @if (second(); as key) {
        <app-issue-work
          class="second"
          [key]="key"
          [holder]="holder()"
          [seed]="seed()"
          (changed)="changed.push($event.key + ' ' + $event.title)"
        />
      }
    </main>
  `,
})
class Host {
  readonly first = signal('FLT-449');
  readonly second = signal<string | null>('FLT-450');
  readonly holder = signal<IssueHolder>('pane');
  readonly seed = signal<IssueSeed | null>(null);
  readonly shown: string[] = [];
  readonly changed: string[] = [];
}

async function render({
  routes = {},
  me = ANNA,
  first = 'FLT-449',
  second = 'FLT-450' as string | null,
}: {
  routes?: Record<string, Reply | readonly Reply[]>;
  me?: Me;
  first?: string;
  second?: string | null;
} = {}) {
  const server = fakeServer({
    ...routesOf(PAGE),
    ...routesOf(PANE),
    'GET /projects/FLT': ok(FLEET),
    'GET /projects/FLT/people': ok([]),
    ...routes,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(me) } },
      { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } },
      { provide: NOW, useValue: () => new Date('2026-11-27T10:00:00') },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.first.set(first);
  fixture.componentInstance.second.set(second);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const page = () => el.querySelector<HTMLElement>('app-issue-work.first')!;
  const pane = () => el.querySelector<HTMLElement>('app-issue-work.second')!;
  const instances = () => fixture.debugElement.queryAll(By.directive(IssueWork));
  return { fixture, el, page, pane, instances, server };
}

const OLEK: Me = {
  ...PIOTR,
  user: { ...PIOTR.user, id: IDEA_PEOPLE.olek.id, name: 'Olek B.', email: 'olek@example.com' },
  ideasBoard: { key: 'IDEA', onBoard: true, archived: false },
};
const idea = (n: 3 | 21): Record<string, Reply> => ({
  [`GET /issues/IDEA-${n}`]: ok(ideaIssue(n)),
  [`GET /issues/IDEA-${n}/activity?show=comments`]: ok({ items: [], nextCursor: null }),
  [`GET /issues/IDEA-${n}/updates?limit=20`]: ok({ items: [], nextCursor: null }),
  [`GET /issues/IDEA-${n}/links`]: ok({ items: [] }),
  [`GET /ideas/IDEA-${n}`]: ok(ideaState(n)),
});
const IDEA_BOARD: Record<string, Reply> = {
  'GET /projects/IDEA': ok(IDEA_PROJECT),
  'GET /projects/IDEA/people': ok({ items: Object.values(IDEA_PEOPLE) }),
  'GET /ideas': ok(pageBoard({ you: { onBoard: true, admin: false } })),
};

const press = (target: Element, letter: string) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key: letter, bubbles: true }));

describe('IssueWork (issue preview plan, task 1b.2)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it('draws the issue as the page does, its crumbs from the holder’s template in the header’s crumb slot, and says it was shown', async () => {
    const { fixture, page } = await render({ second: null });
    expect([
      page().querySelector('app-page-header .crumb > nav[aria-label="Breadcrumb"]')?.textContent,
      page().querySelector('h1')?.textContent?.trim(),
      page().querySelector('app-details-rail h2')?.textContent?.trim(),
      getComputedStyle(page()).display,
      fixture.componentInstance.shown,
    ]).toEqual(['FLT-449', PAGE.title, 'Details', 'contents', ['FLT-449']]);
  });

  it('hides the view’s foot lines from the rows it draws (an epic’s children), so the issue reads the same in every holder (For you design, "The foot line on the work"; invariant 6)', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: FOOT_LINES, useValue: signal(new Map([['FLT-451', null]])) }],
    });
    const { instances } = await render();
    expect(instances().map((work) => work.injector.get(FOOT_LINES, undefined))).toEqual([
      null,
      null,
    ]);
  });

  it('on the page: no key holder, an h1, and the page’s ids as they always were', async () => {
    const { page } = await render({ second: null });
    expect([
      page().hasAttribute('data-key-holder'),
      page().querySelector('h1 #title-button') !== null,
      page().querySelector('#status-button') !== null,
      page().querySelector('#description-edit') !== null,
      page().querySelector('#details-heading') !== null,
    ]).toEqual([false, true, true, true, true]);
  });
});

describe('IssueWork, two instances on one screen (issue preview plan, tasks 1b.3 and 1b.4)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    sessionStorage.clear();
    document.body.replaceChildren();
  });

  it('repeats no id, and every aria-labelledby names an element inside its own instance', async () => {
    const { el, page, pane } = await render();
    const ids = [...el.querySelectorAll('[id]')].map((node) => node.id);
    const unresolved = [page(), pane()].flatMap((instance) =>
      [...instance.querySelectorAll('[aria-labelledby]')].flatMap((node) =>
        node
          .getAttribute('aria-labelledby')!
          .split(/\s+/)
          .filter((id) => !instance.querySelector(`[id="${id}"]`))
          .map((id) => `${node.tagName.toLowerCase()} → ${id}`),
      ),
    );
    expect([ids.length > 8, ids.filter((id, i) => ids.indexOf(id) !== i), unresolved]).toEqual([
      true,
      [],
      [],
    ]);
    expect(pane().querySelector('[id$="status-button"]')?.id).toMatch(/^p\d+-status-button$/);
  });

  it('tells For you once per key that each holder showed the issue (For you plan task 1.5)', async () => {
    const { fixture, server } = await render({
      routes: {
        'POST /issues/FLT-449/seen': { status: 204 },
        'POST /issues/FLT-450/seen': { status: 204 },
      },
    });
    const seen = () =>
      server.calls.filter((call) => call.path.endsWith('/seen')).map((call) => call.path);
    expect(seen().sort()).toEqual(['/issues/FLT-449/seen', '/issues/FLT-450/seen']);
    // The pane walks to the page's issue: its own open; then the modal holds the other one.
    fixture.componentInstance.second.set('FLT-449');
    await fixture.whenStable();
    fixture.componentInstance.holder.set('modal');
    fixture.componentInstance.second.set('FLT-450');
    await fixture.whenStable();
    expect(seen().slice(2)).toEqual(['/issues/FLT-449/seen', '/issues/FLT-450/seen']);
  });

  it('says on the stream which issues the page and the pane show, draws who else is there under each title, and lets go as the pane walks away (live updates design, "Presence")', async () => {
    const maja = { id: '019aa0c0-0000-7000-8000-000000000005', name: 'Maja W.', image: null };
    const { fixture, page, pane, server } = await render({
      routes: {
        'PUT /live/presence/FLT-449?stream=s1': { status: 204 },
        'PUT /live/presence/FLT-450?stream=s1': { status: 204 },
        'PUT /live/presence/FLT-451?stream=s1': {
          status: 404,
          body: { statusCode: 404, code: 'not_found', message: 'Not Found' },
        },
        'DELETE /live/presence/FLT-450?stream=s1': { status: 204 },
        'GET /live/presence/FLT-449': ok({ people: [maja] }),
        'GET /live/presence/FLT-450': ok({ people: [] }),
      },
    });
    const live = fakeLive();
    live.stream.set({ id: 's1' });
    await fixture.whenStable();
    await vi.waitFor(() =>
      expect(page().querySelector('app-presence-line')?.textContent).toContain('Maja W. is here'),
    );
    expect(pane().querySelector('app-presence-line')).toBeNull();
    const presence = () =>
      server.calls
        .filter((call) => call.path.startsWith('/live/presence') && call.method !== 'GET')
        .map((call) => `${call.method} ${call.path}`);
    expect(presence()).toEqual([
      'PUT /live/presence/FLT-449?stream=s1',
      'PUT /live/presence/FLT-450?stream=s1',
    ]);
    fixture.componentInstance.second.set(null);
    await fixture.whenStable();
    await vi.waitFor(() =>
      expect(presence().at(-1)).toBe('DELETE /live/presence/FLT-450?stream=s1'),
    );
  });

  it('in a frame: a key holder, the title an h2 (the view’s h1 stays the one), Details open on a narrow window where the page’s is closed', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(width < 640px)',
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const { el, page, pane } = await render();
    expect([
      pane().hasAttribute('data-key-holder'),
      pane().querySelector('app-issue-title h2')?.textContent?.trim(),
      pane().querySelector('h1'),
      [...el.querySelectorAll('h1')].map((h1) => h1.textContent?.trim()),
      page().querySelector('app-details-rail app-disclosure') !== null,
      pane().querySelector('app-details-rail app-disclosure'),
      pane().querySelector('app-details-rail h2')?.textContent?.trim(),
    ]).toEqual([true, PANE.title, null, ['Issues', PAGE.title], true, null, 'Details']);
  });

  it('answers L in the instance focus is in, and on the page only outside the frame', async () => {
    const { fixture, page, pane } = await render();
    const picker = (instance: HTMLElement) =>
      instance.querySelector('app-links-section input[role="combobox"]') !== null;
    press(pane().querySelector('app-issue-title button')!, 'l');
    await fixture.whenStable();
    expect([picker(page()), picker(pane())]).toEqual([false, true]);
    press(document.body, 'l');
    await fixture.whenStable();
    expect([picker(page()), picker(pane())]).toEqual([true, true]);
  });

  it('answers E in the instance focus is in', async () => {
    const { fixture, page, pane } = await render();
    const editing = (instance: HTMLElement) =>
      instance.querySelector('app-description-card app-description-field') !== null;
    press(pane().querySelector('app-issue-title button')!, 'e');
    await fixture.whenStable();
    expect([editing(page()), editing(pane())]).toEqual([false, true]);
  });

  it('after Try again in a frame, puts focus on the frame’s own heading, not the h1 of the page under it', async () => {
    const { fixture, pane } = await render({
      routes: { 'GET /issues/FLT-450': [{ status: 500, body: '' }, ok(PANE)] },
    });
    pane().querySelector<HTMLButtonElement>('app-page-state button')!.click();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(document.activeElement).toBe(pane().querySelector('app-issue-title h2'));
    });
  });

  it('gives each instance its own idea’s page state: its own read, its own run, its own composer', async () => {
    const { fixture, instances } = await render({
      me: OLEK,
      first: 'IDEA-3',
      second: 'IDEA-21',
      routes: { ...idea(3), ...idea(21), ...IDEA_BOARD },
    });
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(fixture.nativeElement.querySelectorAll('app-idea-body').length).toBe(2);
    });
    const ids = [...fixture.nativeElement.querySelectorAll('[id]')].map((node: Element) => node.id);
    expect([
      ids.filter((id: string, i: number) => ids.indexOf(id) !== i),
      ids.filter((id: string) => /^(p\d+-)?idea-(updates|delivery)-heading$/.test(id)).length,
      ids.includes('idea-updates-heading') && ids.includes('idea-delivery-heading'),
    ]).toEqual([[], 4, true]);
    const [first, second] = instances().map((each) => each.injector.get(IdeaPageState));
    expect([
      first === second,
      first?.stateOf('IDEA-3') !== undefined,
      first?.stateOf('IDEA-21'),
      second?.stateOf('IDEA-21') !== undefined,
      second?.stateOf('IDEA-3'),
    ]).toEqual([false, true, undefined, true, undefined]);
  });
  // Review 1 of delivery 1: what no spec pinned before.
  it('puts focus on the frame’s own heading when a part’s refocus has no target, never the h1 of the page the frame stands in', async () => {
    const { fixture, pane, instances } = await render();
    const shell = document.createElement('app-page');
    shell.innerHTML = '<h1>Issues</h1>';
    pane().before(shell);
    shell.append(pane());
    const part = fixture.debugElement.query(By.css('app-issue-work.second app-description-card'));
    const heading = pane().querySelector('app-issue-title h2');
    (document.activeElement as HTMLElement | null)?.blur();
    refocusAfterRender(part.injector, part.nativeElement as HTMLElement);
    TestBed.tick();
    expect(document.activeElement).toBe(heading);
    (document.activeElement as HTMLElement | null)?.blur();
    (instances()[1]!.componentInstance as unknown as { refocus(): void }).refocus();
    TestBed.tick();
    expect(document.activeElement).toBe(heading);
  });

  it('shows an idea’s “Why it matters” card with “Draft kept” while a closed draft waits, though nothing follows the pitch', async () => {
    keepDraft(
      IDEA_PEOPLE.olek.id,
      'IDEA-21',
      JSON.stringify({ markdown: 'Half a why', baseline: '', version: 1, closed: true }),
    );
    const { fixture, page } = await render({
      me: OLEK,
      first: 'IDEA-21',
      second: null,
      routes: { ...idea(21), ...IDEA_BOARD },
    });
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(page().querySelector('app-idea-body')).not.toBeNull();
    });
    const card = page().querySelector('app-description-card');
    expect([
      card?.querySelector('h2')?.textContent?.trim(),
      card?.querySelector('.kept')?.textContent?.trim(),
    ]).toEqual(['Why it matters, and for whom', 'Draft kept']);
  });

  it('sends and draws one instance’s queued changes while the other loads its issue', async () => {
    const { fixture, page, instances, server } = await render({
      routes: {
        'PATCH /issues/FLT-449': [
          ok({ ...PAGE, title: 'Sign in once', version: PAGE.version + 1 }),
          ok({ ...PAGE, title: 'Sign in once a shift', version: PAGE.version + 2 }),
        ],
      },
    });
    const [mine, other] = instances().map((each) => each.injector.get(IssueStore));
    const first = mine!.update({ title: 'Sign in once' });
    const second = mine!.update({ title: 'Sign in once a shift' });
    void other!.load('FLT-450');
    expect([(await first).ok, (await second).ok]).toEqual([true, true]);
    await fixture.whenStable();
    expect([
      server.calls
        .filter((call) => call.method === 'PATCH')
        .map((call) => (call.body as { title: string }).title),
      page().querySelector('h1')?.textContent?.trim(),
    ]).toEqual([['Sign in once', 'Sign in once a shift'], 'Sign in once a shift']);
  });
});

describe('IssueWork in a frame (issue preview plan, task 2a.2)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });
  const NEXT = fleetIssue({
    id: '019aa0c0-0000-7000-8000-000000000502',
    key: 'FLT-451',
    title: 'Offline banner never leaves',
  });
  const saved = { ...PANE, version: PANE.version + 1, title: 'Token expiry after a cold start' };

  it('says changed with the issue the server answered, never for the first read', async () => {
    const { fixture, instances } = await render({ routes: { 'PATCH /issues/FLT-450': ok(saved) } });
    expect(fixture.componentInstance.changed).toEqual([]);
    await instances()[1]!.injector.get(IssueStore).update({ title: saved.title });
    await fixture.whenStable();
    expect(fixture.componentInstance.changed).toEqual([`FLT-450 ${saved.title}`]);
  });

  it('on a new key waits for the save on its way, says it changed, then loads the next issue', async () => {
    const { fixture, instances, pane, server } = await render({
      routes: { 'PATCH /issues/FLT-450': ok(saved), ...routesOf(NEXT) },
    });
    let release = () => undefined as void;
    const gate = new Promise<void>((done) => (release = done));
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      if (init?.method === 'PATCH') await gate;
      return server.fetch(input, init);
    });
    const saving = instances()[1]!.injector.get(IssueStore).update({ title: saved.title });
    fixture.componentInstance.second.set('FLT-451');
    await new Promise((done) => setTimeout(done));
    fixture.detectChanges();
    const asked = () => server.calls.filter((call) => call.path === '/issues/FLT-451').length;
    expect([asked(), pane().querySelector('h2')?.textContent?.trim()]).toEqual([0, saved.title]);
    release();
    expect(await saving).toEqual({ ok: true });
    await fixture.whenStable();
    expect([
      fixture.componentInstance.changed,
      asked(),
      pane().querySelector('h2')?.textContent?.trim(),
    ]).toEqual([[`FLT-450 ${saved.title}`], 1, NEXT.title]);
  });

  // Review of delivery 4b: an idea's own writes (an update posted, work attached) are kept by its page state, so a walk waits for them, their toast and Undo included.
  it('on a new key waits for an idea’s update on its way, its toast with Undo, then reads the next idea whole', async () => {
    const posted = {
      id: '019aa0c0-0000-7000-8000-000000007009',
      issueKey: 'IDEA-3',
      author: IDEA_PEOPLE.olek,
      occurredAt: '2026-11-27T09:00:00.000Z',
      via: 'web',
      clientName: null,
      body: 'Car park two has no signal at all.',
      version: 1,
      editedAt: null,
      deleted: null,
      health: 'at_risk',
    };
    const { fixture, instances, pane, server } = await render({
      me: OLEK,
      second: 'IDEA-3',
      routes: {
        ...idea(3),
        ...idea(21),
        ...IDEA_BOARD,
        'POST /issues/IDEA-3/updates': { status: 201, body: posted },
      },
    });
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(pane().querySelector('app-update-composer textarea')).not.toBeNull();
    });
    let release = () => undefined as void;
    const gate = new Promise<void>((done) => (release = done));
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      if (init?.method === 'POST') await gate;
      return server.fetch(input, init);
    });
    const field = pane().querySelector<HTMLTextAreaElement>('app-update-composer textarea')!;
    field.value = posted.body;
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    const state = instances()[1]!.injector.get(IdeaPageState);
    expect(state.busy()).toBe(true);
    fixture.componentInstance.second.set('IDEA-21');
    await new Promise((done) => setTimeout(done));
    const asked = (path: string) => server.calls.filter((call) => call.path === path).length;
    expect(asked('/issues/IDEA-21')).toBe(0);
    release();
    const toasts = TestBed.inject(ToastService);
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(state.stateOf('IDEA-21')).toBeDefined();
    });
    expect([toasts.current()?.text, toasts.current()?.action?.label, state.busy()]).toEqual([
      `Posted on “${ideaIssue(3).title}”`,
      'Undo',
      false,
    ]);
    expect(pane().querySelector('h2')?.textContent?.trim()).toBe(ideaIssue(21).title);
  });

  it('reads an idea again only while it is the one opened, so a late read for the last one never drops the next one’s', async () => {
    const { fixture, instances, server } = await render({
      me: OLEK,
      second: 'IDEA-3',
      routes: { ...idea(3), ...idea(21), ...IDEA_BOARD },
    });
    const state = () => instances()[1]!.injector.get(IdeaPageState);
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(state().stateOf('IDEA-3')).toBeDefined();
    });
    fixture.componentInstance.second.set('IDEA-21');
    await vi.waitFor(() =>
      expect(server.calls.some((call) => call.path === '/ideas/IDEA-21')).toBe(true),
    );
    const before = server.calls.filter((call) => call.path === '/ideas/IDEA-3').length;
    await state().refresh('IDEA-3');
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(state().stateOf('IDEA-21')).toBeTruthy();
    });
    expect(server.calls.filter((call) => call.path === '/ideas/IDEA-3').length).toBe(before);
  });

  it('says a field is open while the title or the link picker is open', async () => {
    const { fixture, instances } = await render();
    const work = instances()[1]!.componentInstance as IssueWork;
    const editor = instances()[1]!.injector.get(IssueEditor);
    expect(work.fieldOpen()).toBe(false);
    editor.editTitle(PANE.title);
    expect(work.fieldOpen()).toBe(true);
    editor.closeTitle();
    (work as unknown as { linking: { set(open: boolean): void } }).linking.set(true);
    expect(work.fieldOpen()).toBe(true);
    fixture.detectChanges();
  });

  it('draws the missing state without its way back, which is the frame’s Close', async () => {
    const { pane, page } = await render({
      routes: {
        'GET /issues/FLT-450': {
          status: 404,
          body: { statusCode: 404, code: 'issue_not_found', message: 'Not found.' },
        },
      },
    });
    expect([
      pane().querySelector('app-page-state h2')?.textContent?.trim(),
      pane().querySelectorAll('app-page-state a').length,
      page().querySelector('h1')?.textContent?.trim(),
    ]).toEqual(['Issue not found', 0, PAGE.title]);
  });
});

describe('IssueWork, the seed (issue preview plan, task 2b.1)', () => {
  afterEach(() => vi.restoreAllMocks());
  const NEXT = fleetIssue({
    id: '019aa0c0-0000-7000-8000-000000000502',
    key: 'FLT-451',
    title: 'Offline banner never leaves',
  });
  const seedOf = (issue: Issue): IssueSeed => ({
    key: issue.key,
    title: issue.title,
    status: issue.status,
    type: issue.type,
    assignee: issue.assignee,
    parent: issue.parent,
    epicColor: issue.epicColor,
    project: FLEET,
  });

  async function held() {
    const rendered = await render({ routes: routesOf(NEXT) });
    let release = () => undefined as void;
    const gate = new Promise<void>((done) => (release = done));
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      if (String(input).endsWith('/issues/FLT-451')) await gate;
      return rendered.server.fetch(input, init);
    });
    return { ...rendered, release };
  }

  it('draws the header from the seed at once, held, over the body’s skeleton; when the issue lands the same header shows it, nothing drawn anew', async () => {
    const { fixture, pane, release } = await held();
    fixture.componentInstance.seed.set(seedOf(NEXT));
    fixture.componentInstance.second.set('FLT-451');
    await new Promise((done) => setTimeout(done));
    fixture.detectChanges();
    const header = pane().querySelector('app-issue-header');
    const pill = () => pane().querySelector('[id$="status-button"]');
    expect([
      pane().querySelector('h2')?.textContent?.trim(),
      pill()?.getAttribute('aria-disabled'),
      pane().querySelector('app-issue-skeleton.body-only') !== null,
      pane().querySelector('app-issue-skeleton .head'),
      pane().querySelector('app-details-rail'),
      pane().querySelector('[role="status"]')?.textContent?.trim(),
    ]).toEqual([NEXT.title, 'true', true, null, null, 'Loading the issue…']);
    release();
    await fixture.whenStable();
    expect([
      pane().querySelector('app-issue-header') === header,
      pane().querySelector('h2')?.textContent?.trim(),
      pill()?.getAttribute('aria-disabled'),
      pane().querySelector('app-issue-skeleton'),
      pane().querySelector('app-details-rail') !== null,
      pane().querySelector('.layout')?.classList.contains('kept-head'),
    ]).toEqual([true, NEXT.title, null, null, true, true]);
  });

  it('with no seed, or one for another key, draws the page’s whole skeleton; a seed that comes after the key is not taken', async () => {
    const { fixture, pane, release } = await held();
    fixture.componentInstance.seed.set(seedOf(PANE));
    fixture.componentInstance.second.set('FLT-451');
    await new Promise((done) => setTimeout(done));
    fixture.detectChanges();
    const whole = () => pane().querySelector('app-page-state app-issue-skeleton:not(.body-only)');
    expect([whole() !== null, pane().querySelector('app-issue-header')]).toEqual([true, null]);
    fixture.componentInstance.seed.set(seedOf(NEXT));
    fixture.detectChanges();
    expect([whole() !== null, pane().querySelector('app-issue-header')]).toEqual([true, null]);
    release();
    await fixture.whenStable();
  });

  it('builds the seed’s status row from the project’s workflow: the moves from its status, and Send to the first forward one', async () => {
    const { fixture, pane, release } = await held();
    fixture.componentInstance.seed.set(seedOf(NEXT));
    fixture.componentInstance.second.set('FLT-451');
    await new Promise((done) => setTimeout(done));
    fixture.detectChanges();
    const seeded = pane().querySelector('.send')?.textContent?.replace(/\s+/g, ' ').trim();
    release();
    await fixture.whenStable();
    expect(seeded).toBe(pane().querySelector('.send')?.textContent?.replace(/\s+/g, ' ').trim());
  });
});

// Issue preview plan, task 4a.2 and call 13: the page under a pane reads again, quietly, when the pane changed something.
describe('IssueWork, the quiet read for a pane over the page (issue preview plan, task 4a.2)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads the issue and its links again after the writes on their way, with no loading state, and tells its parts', async () => {
    const saved = { ...PAGE, version: PAGE.version + 1, title: 'Sign-in loop on tablets' };
    const { fixture, instances, page, server } = await render({
      second: null,
      routes: { 'PATCH /issues/FLT-449': ok(saved) },
    });
    let release = () => undefined as void;
    const gate = new Promise<void>((done) => (release = done));
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      if (init?.method === 'PATCH') await gate;
      return server.fetch(input, init);
    });
    const work = instances()[0]!;
    const store = work.injector.get(IssueStore);
    const reads = () =>
      server.calls.filter(
        (call) =>
          call.method === 'GET' &&
          (call.path === '/issues/FLT-449' || call.path === '/issues/FLT-449/links'),
      ).length;
    const before = reads();
    const saving = store.update({ title: saved.title });
    const reading = (work.componentInstance as IssueWork).readAgain();
    await new Promise((done) => setTimeout(done));
    const waited = reads() - before;
    release();
    await saving;
    await reading;
    fixture.detectChanges();
    expect([
      waited,
      reads() - before,
      store.state(),
      store.readsAgain(),
      !!page().querySelector('app-issue-skeleton'),
    ]).toEqual([0, 2, 'ready', 1, false]);
  });

  it('says changed when a link is added or removed in a frame, so the page under it reads its links again', async () => {
    const LINK = {
      id: '019aa0c0-0000-7000-8001-000000000212',
      as: 'blocks',
      issue: {
        id: '019aa0c0-0000-7000-8002-000000000212',
        key: 'FLT-212',
        title: 'Keep the arrival window',
        type: PANE.type,
        status: PANE.status,
        assignee: null,
      },
    };
    const { fixture, instances } = await render({
      routes: {
        'GET /issues/FLT-450/links': ok({ items: [LINK] }),
        'DELETE /issues/FLT-450/links/019aa0c0-0000-7000-8001-000000000212': { status: 204 },
      },
    });
    const pane = instances()[1]!.componentInstance as unknown as {
      removeLink(link: unknown): Promise<void>;
    };
    await pane.removeLink(LINK);
    await fixture.whenStable();
    expect(fixture.componentInstance.changed).toEqual([`FLT-450 ${PANE.title}`]);
  });

  it('offers its own issue’s readers in the @ picker of a frame’s composer, and leaves the composer open when Escape closes the picker (For you plan, task 4b.2)', async () => {
    TestBed.overrideProvider(DESCRIPTION_EDITOR, {
      useValue: () => Promise.resolve(DescriptionEditor),
    });
    const { fixture, instances, pane } = await render({
      routes: {
        'GET /projects/FLT/people': ok([PEOPLE.anna, PEOPLE.piotr]),
        'GET /users': ok([]),
      },
    });
    const work = instances()[1]!;
    const editor = work.injector.get(IssueEditor);
    editor.openComposer();
    const text = await vi.waitFor(() => {
      const found = pane().querySelector<HTMLElement & { editor: Editor }>('.ProseMirror');
      expect(found).not.toBeNull();
      return found!;
    });
    // Typed where the caret is: the picker opens only in the focused text.
    text.editor.view.focus();
    for (const char of '@pi') {
      const { state } = text.editor.view;
      text.editor.view.dispatch(state.tr.insertText(char, state.selection.from));
    }
    await fixture.whenStable();
    const offered = () =>
      [...document.querySelectorAll('app-mention-picker [role="option"]')].map((row) =>
        row.textContent?.trim(),
      );
    expect(offered()).toEqual(['Piotr']);
    text.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    await fixture.whenStable();
    expect([
      offered(),
      editor.composerOpen(),
      (work.componentInstance as IssueWork).fieldOpen(),
      text.editor.state.doc.textContent,
    ]).toEqual([[], true, true, '@pi']);
  });
});

describe('IssueWork, Link a new issue (team review I5)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('says after the link what the dialog could not add, as every page’s created toast does (review minor 1)', async () => {
    const { instances } = await render({
      second: null,
      routes: { 'POST /issues/FLT-449/links': ok(issueLink('FLT-9', 'blocked_by')) },
    });
    const work = instances()[0]!;
    let data: NewIssueData | undefined;
    vi.spyOn(work.injector.get(Dialog), 'open').mockImplementation((_, config) => {
      data = (config as DialogConfig<NewIssueData>).data ?? undefined;
      return {} as ReturnType<Dialog['open']>;
    });
    const opener = document.createElement('button');
    await (
      work.componentInstance as unknown as { newLinkedIssue(opener: HTMLElement): Promise<void> }
    ).newLinkedIssue(opener);
    data!.created({ key: 'FLT-9', sprint: null, sprintFailed: null, another: false, notAdded: 2 });
    const toasts = TestBed.inject(ToastService);
    await vi.waitFor(() =>
      expect(toasts.current()?.text).toBe(
        'Created FLT-9, blocking this request. 2 files were not added.',
      ),
    );
  });
});

describe('IssueWork, the follow line (For you plan, task 3.2)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    sessionStorage.clear();
    document.body.replaceChildren();
  });
  const follow = (following: boolean, why: string | null, hand: string | null = null): Reply =>
    ok({ following, why, hand, waiting: null });
  const line = (holder: HTMLElement) => {
    const found = holder.querySelector('app-follow-line');
    return found && [...found.children].map((part) => part.textContent?.trim()).join(' ');
  };
  const puts = (server: { calls: { method: string; path: string; body: unknown }[] }) =>
    server.calls.filter((call) => call.method === 'PUT').map((call) => [call.path, call.body]);

  for (const holder of ['pane', 'modal'] as const)
    it(`draws the same line on the page and in the ${holder}, under the status row`, async () => {
      const { fixture, page, pane } = await render({
        routes: {
          'GET /issues/FLT-449/follow': follow(true, 'reported'),
          'GET /issues/FLT-450/follow': follow(false, null),
        },
      });
      fixture.componentInstance.holder.set(holder);
      await fixture.whenStable();
      expect([line(page()), line(pane())]).toEqual([
        'You follow it: you reported it. Following F',
        'You do not follow it. Follow F',
      ]);
      const toggle = page().querySelector('app-follow-line button')!;
      expect([
        toggle.getAttribute('aria-pressed'),
        toggle.querySelector('app-key-cap'),
        page().querySelector('app-issue-header .row + app-follow-line') !== null,
      ]).toEqual(['true', null, true]);
    });

  it('draws no line when the follow read fails, and the issue still opens', async () => {
    const { page } = await render({
      second: null,
      routes: { 'GET /issues/FLT-449/follow': { status: 500 } },
    });
    expect([line(page()), page().querySelector('h1')?.textContent?.trim()]).toEqual([
      null,
      PAGE.title,
    ]);
  });

  it('turns following over with F in its own holder only, says so with Undo, and Undo puts back the default after a first choice', async () => {
    const { fixture, pane, server } = await render({
      routes: {
        'GET /issues/FLT-449/follow': follow(false, null),
        'GET /issues/FLT-450/follow': follow(false, null),
        'PUT /issues/FLT-450/follow': [follow(true, 'chosen'), follow(false, null)],
      },
    });
    const toggle = pane().querySelector<HTMLElement>('app-follow-line button')!;
    toggle.focus();
    press(toggle, 'f');
    await fixture.whenStable();
    const toasts = TestBed.inject(ToastService);
    expect([line(pane()), toasts.message(), puts(server)]).toEqual([
      'You follow it: you chose to follow it. Following F',
      'You follow FLT-450.',
      [['/issues/FLT-450/follow', { state: 'follow' }]],
    ]);
    toasts.current()?.action?.run();
    await fixture.whenStable();
    expect([line(pane()), toasts.message(), puts(server).at(-1), document.activeElement]).toEqual([
      'You do not follow it. Follow F',
      'You no longer follow FLT-450.',
      ['/issues/FLT-450/follow', { state: 'default' }],
      toggle,
    ]);
  });

  // A stop with or without a default reason left behind it: Undo puts the stop back either way.
  for (const why of ['assigned', 'chosen'] as const)
    it(`puts a stop back with Undo after following again by hand answers ${why}`, async () => {
      const { fixture, page, server } = await render({
        second: null,
        routes: {
          'GET /issues/FLT-449/follow': follow(false, null, 'stop'),
          'PUT /issues/FLT-449/follow': [follow(true, why, 'follow'), follow(false, null, 'stop')],
        },
      });
      page().querySelector<HTMLElement>('app-follow-line button')!.click();
      await fixture.whenStable();
      TestBed.inject(ToastService).current()?.action?.run();
      await fixture.whenStable();
      expect(puts(server)).toEqual([
        ['/issues/FLT-449/follow', { state: 'follow' }],
        ['/issues/FLT-449/follow', { state: 'stop' }],
      ]);
    });

  // A hand follow shown as its own reason or hidden behind a default one: Undo of the stop puts it back.
  for (const why of ['chosen', 'assigned'] as const)
    it(`undoes a stop with follow when the person had a hand follow under ${why}`, async () => {
      const { fixture, page, server } = await render({
        second: null,
        routes: {
          'GET /issues/FLT-449/follow': follow(true, why, 'follow'),
          'PUT /issues/FLT-449/follow': [follow(false, null, 'stop'), follow(true, why, 'follow')],
        },
      });
      page().querySelector<HTMLElement>('app-follow-line button')!.click();
      await fixture.whenStable();
      expect(TestBed.inject(ToastService).message()).toBe('You no longer follow FLT-449.');
      TestBed.inject(ToastService).current()?.action?.run();
      await fixture.whenStable();
      expect(puts(server).map(([, body]) => body)).toEqual([
        { state: 'stop' },
        { state: 'follow' },
      ]);
    });

  it('offers Follow or Stop following in the command menu once the line is drawn', async () => {
    const { instances, fixture } = await render({
      second: null,
      routes: { 'GET /issues/FLT-449/follow': follow(true, 'assigned') },
    });
    await fixture.whenStable();
    const work = instances()[0]!.componentInstance as unknown as {
      commands(): { verbs: { id: string; label: string; keys?: string }[] };
    };
    expect(work.commands().verbs.filter((verb) => verb.id === 'follow')).toEqual([
      expect.objectContaining({ label: 'Stop following FLT-449', keys: 'F' }),
    ]);
  });
});

describe('IssueWork, Nothing to answer (For you plan, task 4c.3)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    sessionStorage.clear();
    document.body.replaceChildren();
  });
  const ASK = '019aa0c0-0000-7000-8000-000000000911';
  const OTHER = '019aa0c0-0000-7000-8000-000000000912';
  const note = (key: string, id: string) => ({
    type: 'comment',
    id,
    issueKey: key,
    author: { id: PIOTR.user.id, name: 'Piotr', image: null },
    occurredAt: '2026-11-27T08:52:00.000Z',
    via: 'web',
    clientName: null,
    body: 'Can you check the tablets?',
    version: 1,
    editedAt: null,
    deleted: null,
    health: null,
  });
  const waiting = (commentId: string | null) =>
    ok({
      following: true,
      why: 'mentioned',
      hand: null,
      waiting: commentId && { commentId, since: '2026-11-27T08:52:00.000Z' },
    });
  const routes = {
    'GET /issues/FLT-449/activity': ok({
      items: [note('FLT-449', ASK), note('FLT-449', OTHER)],
      nextCursor: null,
    }),
    'GET /issues/FLT-450/activity': ok({ items: [note('FLT-450', ASK)], nextCursor: null }),
    'GET /issues/FLT-449/follow': waiting(ASK),
    'GET /issues/FLT-450/follow': waiting(null),
  };
  const answers = (holder: HTMLElement) =>
    [...holder.querySelectorAll('li[appCommentEntry]')].map(
      (entry) => entry.querySelector('button.answer')?.textContent?.trim() ?? null,
    );
  const releases = (server: { calls: { method: string; path: string; body: unknown }[] }) =>
    server.calls
      .filter((call) => call.path.includes('/release'))
      .map((call) => [call.path, call.body]);

  for (const holder of ['pane', 'modal'] as const)
    it(`draws it beside the waiting comment only, on the page and in the ${holder} alike`, async () => {
      const { fixture, page, pane } = await render({
        routes: { ...routes, 'GET /issues/FLT-450/follow': waiting(ASK) },
      });
      fixture.componentInstance.holder.set(holder);
      await fixture.whenStable();
      expect([answers(page()), answers(pane())]).toEqual([
        ['Nothing to answer', null],
        ['Nothing to answer'],
      ]);
    });

  it('releases with X in its own holder only where a mention waits, says so with Undo, and Undo brings the button back', async () => {
    const { fixture, page, pane, server } = await render({
      routes: {
        ...routes,
        'POST /issues/FLT-449/release': ok({ previous: '2026-11-20T08:00:00.000001Z' }),
        'POST /issues/FLT-449/release/undo': { status: 204 },
      },
    });
    document.body.append(fixture.nativeElement as HTMLElement);
    // Nothing waits in the pane: X there does nothing.
    const title = pane().querySelector<HTMLElement>('h2')!;
    title.tabIndex = -1;
    title.focus();
    press(title, 'x');
    await fixture.whenStable();
    expect(releases(server)).toEqual([]);
    const button = page().querySelector<HTMLElement>('button.answer')!;
    button.focus();
    press(button, 'x');
    await fixture.whenStable();
    const toasts = TestBed.inject(ToastService);
    expect([answers(page()), toasts.message(), document.activeElement?.tagName]).toEqual([
      [null, null],
      'Nothing to answer on FLT-449.',
      'H1',
    ]);
    toasts.current()?.action?.run();
    await fixture.whenStable();
    expect([releases(server), answers(page())]).toEqual([
      [
        ['/issues/FLT-449/release', {}],
        ['/issues/FLT-449/release/undo', { previous: '2026-11-20T08:00:00.000001Z' }],
      ],
      ['Nothing to answer', null],
    ]);
  });

  it('takes the button away once a comment of the person is posted, which answers', async () => {
    const MINE = '019aa0c0-0000-7000-8000-000000000913';
    const { instances, fixture, page } = await render({
      second: null,
      routes: {
        ...routes,
        'POST /issues/FLT-449/comments': ok({
          ...note('FLT-449', MINE),
          type: undefined,
          body: 'On it.',
        }),
      },
    });
    await fixture.whenStable();
    expect(answers(page())).toContain('Nothing to answer');
    const work = instances()[0]!.componentInstance as unknown as {
      editor: IssueEditor;
      sendComment(): Promise<void>;
    };
    work.editor.openComposer();
    work.editor.typeComment('On it.');
    await work.sendComment();
    await fixture.whenStable();
    expect(answers(page())).not.toContain('Nothing to answer');
  });

  it('offers Nothing to answer in the command menu only while a mention waits', async () => {
    const { instances, fixture, page } = await render({
      second: null,
      routes: {
        ...routes,
        'POST /issues/FLT-449/release': ok({ previous: null }),
      },
    });
    await fixture.whenStable();
    const work = instances()[0]!.componentInstance as unknown as {
      commands(): { verbs: { id: string; label: string; keys?: string }[] };
    };
    expect(work.commands().verbs.filter((verb) => verb.id === 'release')).toEqual([
      expect.objectContaining({ label: 'Nothing to answer on FLT-449', keys: 'X' }),
    ]);
    page().querySelector<HTMLElement>('button.answer')!.click();
    await fixture.whenStable();
    expect(work.commands().verbs.filter((verb) => verb.id === 'release')).toEqual([]);
  });
});

describe('IssueWork, Nothing to answer once already answered', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    sessionStorage.clear();
    document.body.replaceChildren();
  });

  it('takes the button away quietly when the server says nothing waits any more', async () => {
    const ASK = '019aa0c0-0000-7000-8000-000000000921';
    const { fixture, page } = await render({
      second: null,
      routes: {
        'GET /issues/FLT-449/activity': ok({
          items: [
            {
              type: 'comment',
              id: ASK,
              issueKey: 'FLT-449',
              author: { id: PIOTR.user.id, name: 'Piotr', image: null },
              occurredAt: '2026-11-27T08:52:00.000Z',
              via: 'web',
              clientName: null,
              body: 'Can you check?',
              version: 1,
              editedAt: null,
              deleted: null,
              health: null,
            },
          ],
          nextCursor: null,
        }),
        'GET /issues/FLT-449/follow': ok({
          following: true,
          why: 'mentioned',
          hand: null,
          waiting: { commentId: ASK, since: '2026-11-27T08:52:00.000Z' },
        }),
        'POST /issues/FLT-449/release': {
          status: 409,
          body: { statusCode: 409, code: 'nothing_waits', message: 'Nothing waits.' },
        },
      },
    });
    page().querySelector<HTMLElement>('button.answer')!.click();
    await fixture.whenStable();
    expect([page().querySelector('button.answer'), TestBed.inject(ToastService).message()]).toEqual(
      [null, null],
    );
  });
});

// Code and releases, review 4 of delivery 4: where the issue's code has landed is read for every delivery issue (without environments for its Release row alone), and nothing in Details moves when the reads land.
describe('IssueWork, where its code has landed', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });
  const rows = (page: HTMLElement) =>
    [...page.querySelectorAll('app-details-rail dt')].map((dt) => dt.textContent?.trim());
  const value = (page: HTMLElement, name: string) =>
    [...page.querySelectorAll('app-details-rail dl > div')]
      .find((row) => row.querySelector('dt')?.textContent?.trim() === name)
      ?.querySelector('dd')
      ?.textContent?.replace(/\s+/g, ' ')
      .trim();

  it('reads it in every delivery project: without environments only the Release row, once a release holds the issue; with them Environment and Release together', async () => {
    const none = await render({
      second: null,
      routes: {
        'GET /projects/FLT/code': ok({ ...CODE_PROJECT, environments: [] }),
        'GET /issues/FLT-449/environments': ok({
          environments: [],
          release: null,
          planned: [],
          suggestion: null,
          openPullRequests: [],
        }),
      },
    });
    expect(
      none.server.calls.filter((call) => call.path === '/issues/FLT-449/environments'),
    ).toHaveLength(1);
    expect(rows(none.page())).not.toContain('Environment');
    // Every delivery issue has a Release row now (release planning design, "The issue").
    expect(value(none.page(), 'Release')).toMatch(/None$/);
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const shipped = await render({
      second: null,
      routes: {
        'GET /projects/FLT/code': ok({ ...CODE_PROJECT, environments: [] }),
        'GET /issues/FLT-449/environments': ok({
          environments: [],
          release: { name: '1.0', state: 'shipped', next: false, target: null, byFact: false },
          planned: [],
          suggestion: null,
          openPullRequests: [],
        }),
      },
    });
    expect(rows(shipped.page())).not.toContain('Environment');
    expect(value(shipped.page(), 'Release')).toBe('1.0 · shipped');
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const some = await render({
      second: null,
      routes: {
        'GET /projects/FLT/code': ok(CODE_PROJECT_ENVIRONMENTS),
        'GET /issues/FLT-449/environments': ok(DSP_221_WHERE),
      },
    });
    expect(
      some.server.calls.filter((call) => call.path === '/issues/FLT-449/environments'),
    ).toHaveLength(1);
    const names = rows(some.page());
    expect(names.slice(names.indexOf('Environment'), names.indexOf('Environment') + 2)).toEqual([
      'Environment',
      'Release',
    ]);
  });

  it('keeps the body’s skeleton while the project’s code settings are read, then the two rows’ room while where the issue is is read', async () => {
    const DPF = fleetIssue({
      id: '019aa0c0-0000-7000-8000-000000000612',
      key: 'DPF-12',
      title: 'Label the bays by aisle',
    });
    const { fixture, page, server } = await render({
      second: null,
      routes: {
        ...routesOf(DPF),
        'GET /projects/DPF': ok({ ...FLEET, key: 'DPF', name: 'Depot floor' }),
        'GET /projects/DPF/people': ok([]),
        'GET /projects/DPF/code': ok(CODE_PROJECT_ENVIRONMENTS),
        'GET /issues/DPF-12/environments': ok(DSP_221_WHERE),
      },
    });
    // Each read waits until the spec lets it answer.
    const gates = new Map<string, () => void>();
    const waits = new Map(
      ['/projects/DPF/code', '/issues/DPF-12/environments'].map((path) => [
        path,
        new Promise<void>((done) => gates.set(path, done)),
      ]),
    );
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      for (const [path, wait] of waits) if (url.endsWith(path)) await wait;
      return server.fetch(input, init);
    });
    const tick = fakeClock(fixture);
    fixture.componentInstance.first.set('DPF-12');
    await tick(0);
    await tick(0);
    // The code settings are unknown: the body waits in its skeleton, as for the issue itself.
    expect(page().querySelector('app-details-rail')).toBeNull();
    expect(page().querySelector('app-issue-skeleton')).not.toBeNull();
    gates.get('/projects/DPF/code')!();
    await tick(0);
    await tick(0);
    // A project with environments reads where the issue is: the two rows hold their room, the rows under them in place.
    const reading = rows(page());
    expect(reading).toEqual(expect.arrayContaining(['Environment', 'Release', 'Labels']));
    expect(value(page(), 'Environment')).toBe('');
    gates.get('/issues/DPF-12/environments')!();
    await tick(0);
    await tick(0);
    expect(rows(page())).toEqual(reading);
    expect(value(page(), 'Environment')).toMatch(/^staging · /);
  });

  it('keeps the body’s skeleton in a project without environments until it knows which release holds the issue, so the Release row never comes in late', async () => {
    const { fixture, page, server } = await render({
      second: null,
      routes: {
        'GET /projects/FLT/code': ok({ ...CODE_PROJECT, environments: [] }),
        'GET /issues/FLT-450/environments': ok({
          environments: [],
          release: { name: '1.0', state: 'shipped', next: false, target: null, byFact: false },
          planned: [],
          suggestion: null,
          openPullRequests: [],
        }),
      },
    });
    let answer!: () => void;
    const wait = new Promise<void>((done) => (answer = done));
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      if (String(input).endsWith('/issues/FLT-450/environments')) await wait;
      return server.fetch(input, init);
    });
    const tick = fakeClock(fixture);
    fixture.componentInstance.first.set('FLT-450');
    await tick(0);
    await tick(0);
    // The issue and the project's code settings are in; only which release holds it is not.
    expect(page().querySelector('app-issue-header')?.textContent).toContain(
      'Token expiry on a cold start',
    );
    expect(page().querySelector('app-details-rail')).toBeNull();
    expect(page().querySelector('app-issue-skeleton')).not.toBeNull();
    answer();
    await tick(0);
    await tick(0);
    expect(rows(page())).not.toContain('Environment');
    expect(value(page(), 'Release')).toBe('1.0 · shipped');
  });
});

describe('IssueWork, files (attachments design)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it('draws the drop veil on the page only: with a preview open, a file pasted on the page goes to the page’s issue', async () => {
    TestBed.configureTestingModule({ providers: [provideFakeXhr()] });
    const { fixture, el } = await render();
    document.body.append(fixture.nativeElement as HTMLElement);
    const paste = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(paste, 'clipboardData', {
      value: { files: [new File(['x'], 'bay-7-photo.jpg')], getData: () => '' },
    });
    document.body.dispatchEvent(paste);
    expect([
      el.querySelectorAll('app-drop-veil').length,
      el.querySelector('app-issue-work.first app-drop-veil') !== null,
      FakeXhr.made.map((xhr) => xhr.url.split('?')[0]),
    ]).toEqual([1, true, ['/api/v1/issues/FLT-449/attachments']]);
  });

  it('sends a comment with the files it carries as rows', async () => {
    const CSV = '019aa0c0-0000-7000-8000-000000000941';
    const { instances, server } = await render({
      second: null,
      routes: {
        'POST /issues/FLT-449/comments': ok({
          id: '019aa0c0-0000-7000-8000-000000000942',
          issueKey: 'FLT-449',
          author: { id: ANNA.user.id, name: ANNA.user.name, image: null },
          occurredAt: '2026-11-27T09:00:00.000Z',
          via: 'web',
          clientName: null,
          body: 'Sizes attached.',
          version: 1,
          editedAt: null,
          deleted: null,
          health: null,
        }),
      },
    });
    const work = instances()[0]!;
    work.injector.get(AttachmentsStore).composerIds.set([CSV]);
    const api = work.componentInstance as unknown as {
      editor: IssueEditor;
      sendComment(): Promise<void>;
    };
    api.editor.openComposer();
    api.editor.typeComment('Sizes attached.');
    await api.sendComment();
    expect(
      server.calls.find((call) => call.method === 'POST' && call.path.endsWith('/comments'))?.body,
    ).toEqual({ id: expect.any(String), body: 'Sizes attached.', attachments: [CSV] });
  });
});
