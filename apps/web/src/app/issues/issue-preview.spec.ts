import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { fakeServer, type Reply } from '../api/testing';
import { PreviewGesture } from '../commands/preview-gesture';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { NOW } from '../ui/format/now';
import { fakeClock } from '../ui/atoms/testing';
import { IssueEditor } from './issue-editor';
import { IssuePreview } from './issue-preview';
import { IssueStore } from './issue.store';
import { IssueWork } from './issue-work';
import { FLEET, fleetIssue } from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const ONE = fleetIssue({ key: 'FLT-450', title: 'Token expiry on a cold start' });
const TWO = fleetIssue({
  id: '019aa0c0-0000-7000-8000-000000000502',
  key: 'FLT-451',
  title: 'Offline banner never leaves',
});
const routesOf = (key: string, body: unknown): Record<string, Reply> => ({
  [`GET /issues/${key}`]: ok(body),
  [`GET /issues/${key}/activity`]: ok({ items: [], nextCursor: null }),
  [`GET /issues/${key}/links`]: ok({ items: [] }),
});

/** A view with the frame, as the issue list draws it after its list. */
@Component({
  imports: [IssuePreview],
  template: `<main>
    <a class="row" href="/issues/FLT-450" i18n>FLT-450</a>
    <app-issue-preview
      [key]="key()"
      [frame]="'pane'"
      [walk]="true"
      [origin]="origin"
      (changed)="changed.push($event.title)"
      (closed)="closed.push($event)"
    />
  </main>`,
})
class View {
  readonly key = signal<string | null>('FLT-450');
  origin: HTMLElement | null = null;
  readonly changed: string[] = [];
  readonly closed: boolean[] = [];
}

async function render(routes: Record<string, Reply | readonly Reply[]> = {}) {
  const server = fakeServer({
    ...routesOf('FLT-450', ONE),
    ...routesOf('FLT-451', TWO),
    'GET /projects/FLT': ok(FLEET),
    'GET /projects/FLT/people': ok([]),
    ...routes,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  const gesture = {
    close: vi.fn(() => Promise.resolve()),
    open: vi.fn(() => Promise.resolve(true)),
    toPage: vi.fn(() => Promise.resolve(true)),
    follow: vi.fn(() => Promise.resolve(true)),
    takeGestured: () => true,
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: PreviewGesture, useValue: gesture },
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } },
      { provide: NOW, useValue: () => new Date('2026-11-27T10:00:00') },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(View);
  const el = fixture.nativeElement as HTMLElement;
  fixture.componentInstance.origin = el.querySelector<HTMLElement>('a.row');
  const tick = fakeClock(fixture);
  await tick(0);
  await fixture.whenStable();
  await tick(0);
  const pane = () => el.querySelector<HTMLElement>('.wl-issue-preview section')!;
  const work = () => fixture.debugElement.query(By.directive(IssueWork));
  const said = () => document.querySelector('[aria-live="polite"]')?.textContent ?? '';
  const escape = (target: Element) =>
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
  return { fixture, el, tick, pane, work, said, escape, gesture, server };
}

describe('IssuePreview, the pane (issue preview plan, task 2a.3)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('draws the issue with the page’s own container in the pane, a region named for the issue, and says it opened', async () => {
    const { pane, work, said, tick } = await render();
    await tick(200);
    expect([
      pane().getAttribute('role'),
      pane().getAttribute('aria-label'),
      pane().hasAttribute('data-key-holder'),
      pane().querySelector('h2.title')?.textContent?.trim(),
      work().componentInstance.holder(),
      pane().querySelector('app-preview-head button')?.textContent?.replace(/\s+/g, ' ').trim(),
      said(),
    ]).toEqual([
      'region',
      'Preview of FLT-450',
      true,
      ONE.title,
      'pane',
      'Open FLT-450',
      `Preview of FLT-450, ${ONE.title}. Tab moves into it, Escape closes it.`,
    ]);
  });

  it('walks to another key in the same frame, saying the walk’s sentence', async () => {
    const { fixture, pane, said, tick } = await render();
    fixture.componentInstance.key.set('FLT-451');
    await tick(0);
    await fixture.whenStable();
    await tick(200);
    expect([
      pane().getAttribute('aria-label'),
      pane().querySelector('h2.title')?.textContent?.trim(),
      said(),
    ]).toEqual(['Preview of FLT-451', TWO.title, `Preview of FLT-451, ${TWO.title}.`]);
  });

  it('closes on Escape only when no field of the issue is open', async () => {
    const { pane, work, escape, gesture } = await render();
    work().injector.get(IssueEditor).editTitle(ONE.title);
    escape(pane());
    expect(gesture.close).not.toHaveBeenCalled();
    work().injector.get(IssueEditor).closeTitle();
    escape(pane());
    expect(gesture.close).toHaveBeenCalledTimes(1);
  });

  it('on close leaves at once, focus on the row, its container kept until its writes have answers, then closed', async () => {
    let release = () => undefined as void;
    const gate = new Promise<void>((done) => (release = done));
    const { fixture, el, pane, work, tick, server } = await render({
      'PATCH /issues/FLT-450': ok({
        ...ONE,
        version: ONE.version + 1,
        title: 'Token expiry after a cold start',
      }),
    });
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      if (init?.method === 'PATCH') await gate;
      return server.fetch(input, init);
    });
    pane().focus();
    const saving = work()
      .injector.get(IssueStore)
      .update({ title: 'Token expiry after a cold start' });
    fixture.componentInstance.key.set(null);
    await tick(0);
    expect([
      pane().classList.contains('out'),
      pane().hasAttribute('inert'),
      document.activeElement === el.querySelector('a.row'),
      !!work(),
      fixture.componentInstance.closed,
    ]).toEqual([true, true, true, true, []]);
    release();
    await saving;
    await tick(0);
    await fixture.whenStable();
    expect([fixture.componentInstance.changed, !!work(), fixture.componentInstance.closed]).toEqual(
      [['Token expiry after a cold start'], false, [true]],
    );
  });

  it('says closed with nothing changed after a visit that changed nothing', async () => {
    const { fixture, tick } = await render();
    fixture.componentInstance.key.set(null);
    await tick(0);
    await fixture.whenStable();
    expect(fixture.componentInstance.closed).toEqual([false]);
  });

  it('draws the missing state with the head’s Close and no Open', async () => {
    const { pane } = await render({
      'GET /issues/FLT-450': {
        status: 404,
        body: { statusCode: 404, code: 'issue_not_found', message: 'Not found.' },
      },
    });
    const names = [...pane().querySelectorAll('app-preview-head button')].map(
      (button) => button.getAttribute('aria-label') ?? button.textContent?.trim(),
    );
    expect([names, pane().querySelector('app-page-state h2')?.textContent?.trim()]).toEqual([
      ['Close the preview'],
      'Issue not found',
    ]);
  });

  it('goes to the page on Open and on Enter on the frame itself', async () => {
    const { pane, gesture, tick } = await render();
    pane().querySelector<HTMLButtonElement>('app-preview-head button')!.click();
    await tick(0);
    pane().dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    await tick(0);
    expect(gesture.toPage.mock.calls).toEqual([['FLT-450'], ['FLT-450']]);
  });

  it('follows a link to another issue in the frame, and sends its own issue’s and a marked link to the page', async () => {
    const { pane, gesture } = await render();
    const body = pane().querySelector('.body')!;
    const click = (href: string, toPage = false) => {
      const link = document.createElement('a');
      link.href = href;
      if (toPage) link.setAttribute('data-to-page', '');
      body.append(link);
      const event = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
      link.dispatchEvent(event);
      link.remove();
      return event.defaultPrevented;
    };
    expect([
      click('/issues/FLT-9'),
      click('/issues/FLT-450#comment-019aa0c0-0000-7000-8000-000000000901'),
      click('/issues/FLT-12', true),
      click('/projects/FLT'),
    ]).toEqual([true, true, true, false]);
    expect([gesture.follow.mock.calls, gesture.toPage.mock.calls]).toEqual([
      [['FLT-9']],
      [
        ['FLT-450', 'comment-019aa0c0-0000-7000-8000-000000000901'],
        ['FLT-12', undefined],
      ],
    ]);
  });
});
