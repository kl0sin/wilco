import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import type { Issue, Me } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { IdeaPageState } from '../ideas/idea-page-state';
import { IDEA_PEOPLE, IDEA_PROJECT, ideaIssue, ideaState, pageBoard } from '../ideas/page-testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { NOW } from '../ui/format/now';
import { keepDraft } from '../session/drafts';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { IssueStore } from './issue.store';
import { IssueWork, type IssueHolder } from './issue-work';
import { FLEET, fleetIssue } from './testing';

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
        <app-issue-work class="second" [key]="key" [holder]="holder()" />
      }
    </main>
  `,
})
class Host {
  readonly first = signal('FLT-449');
  readonly second = signal<string | null>('FLT-450');
  readonly holder = signal<IssueHolder>('pane');
  readonly shown: string[] = [];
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
