import { InteractivityChecker } from '@angular/cdk/a11y';
import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { CUSTOM_ELEMENTS_SCHEMA, Component, Injector, getDebugNode, signal } from '@angular/core';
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
import { announcePolitely } from '../ui/atoms/announce';
import { IssueEditor } from './issue-editor';
import { IssuePreview } from './issue-preview';
import { IssueStore } from './issue.store';
import { IssueWork } from './issue-work';
import { FLEET, PEOPLE, fleetIssue } from './testing';
import type { Editor } from '@tiptap/core';
import { DescriptionEditor } from './description-editor';
import { DESCRIPTION_EDITOR } from './description-field';
import type { IssueSeed } from '../commands/issue-seed';
import { ClickChoice } from '../session/click-choice';
import { ToastService } from '../toasts/toast.service';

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
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `<main>
    <app-page>
      <h1 i18n>Issues</h1>
      <a class="row" href="/issues/FLT-450" i18n>FLT-450</a>
      @if (late()) {
        <a class="late" [attr.data-peek]="'FLT-450'" href="/issues/FLT-450" i18n>FLT-450</a>
      }
      <div class="idea-row">
        <button type="button" class="update" tabindex="-1" i18n>Update</button>
        <input class="say" type="text" aria-label="What changed" i18n-aria-label />
      </div>
      <app-issue-preview
        [key]="key()"
        [frame]="frame"
        [walk]="true"
        [seed]="seed()"
        [origin]="origin"
        [waited]="waited"
        [hostKey]="hostKey()"
        [under]="under()"
        [idea]="idea()"
        [fitted]="fitted()"
        [originRow]="originRow"
        (changed)="changed.push($event.title)"
        (commented)="commented.push($event)"
        (shown)="shown.push($event.key)"
        (resized)="widths.push($event)"
        (closed)="closed.push($event)"
      />
    </app-page>
  </main>`,
})
class View {
  readonly key = signal<string | null>('FLT-450');
  frame: 'pane' | 'modal' = 'pane';
  waited = false;
  origin: HTMLElement | null = null;
  readonly changed: string[] = [];
  readonly commented: string[] = [];
  readonly shown: string[] = [];
  readonly closed: boolean[] = [];
  readonly widths: number[] = [];
  readonly seed = signal<IssueSeed | null>(null);
  readonly hostKey = signal<string | null>(null);
  readonly under = signal<string | null>(null);
  readonly idea = signal(false);
  readonly fitted = signal<number | null>(null);
  originRow: HTMLElement | null = null;
  /** The view draws the issue's link, though it gave the frame no origin (a reload, before the view found it). */
  readonly late = signal(false);
}

async function render(
  routes: Record<string, Reply | readonly Reply[]> = {},
  {
    gestured = true,
    row = true,
    frame = 'pane' as 'pane' | 'modal',
    waited = false,
    under = null as string | null,
    late = false,
  } = {},
) {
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
    takeGestured: () => gestured,
    takeAbrupt: vi.fn(() => false),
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
  if (row) fixture.componentInstance.origin = el.querySelector<HTMLElement>('a.row');
  fixture.componentInstance.frame = frame;
  fixture.componentInstance.waited = waited;
  fixture.componentInstance.under.set(under);
  fixture.componentInstance.late.set(late);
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

  // For you plan, task 2b.2: a comment sent in the frame is handed on for the view's row; it changes no field, so the view reads nothing again on close.
  it('hands on a comment sent in the frame by its key, and says closed with nothing changed', async () => {
    const { fixture, work, tick } = await render();
    (work().componentInstance as IssueWork).commented.emit('FLT-450');
    fixture.componentInstance.key.set(null);
    await tick(0);
    await fixture.whenStable();
    expect([fixture.componentInstance.commented, fixture.componentInstance.closed]).toEqual([
      ['FLT-450'],
      [false],
    ]);
  });

  // For you review 1: the issue the frame drew is handed on, so For you tells a status the person sent from one someone else moved since its read.
  it('hands on each issue the frame drew', async () => {
    const { fixture } = await render();
    expect(fixture.componentInstance.shown).toContain('FLT-450');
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
      ['More for the preview', 'Close the preview'],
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
    const { pane, gesture, tick } = await render();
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
    // To the page once the issue's writes have their answers (none here).
    await tick(0);
    expect([gesture.follow.mock.calls, gesture.toPage.mock.calls]).toEqual([
      [['FLT-9']],
      [
        ['FLT-450', 'comment-019aa0c0-0000-7000-8000-000000000901'],
        ['FLT-12', undefined],
      ],
    ]);
  });
});

describe('IssuePreview, the seed, the setting and the grip (issue preview plan, tasks 2b.1 to 2b.3)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('with a seed, draws the header at once, held, over the body’s skeleton, until the issue lands', async () => {
    let release = () => undefined as void;
    const gate = new Promise<void>((done) => (release = done));
    const { fixture, pane, tick, server } = await render();
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      if (String(input).endsWith('/issues/FLT-451')) await gate;
      return server.fetch(input, init);
    });
    const row = TWO;
    fixture.componentInstance.seed.set({
      key: row.key,
      title: row.title,
      status: row.status,
      type: row.type,
      assignee: row.assignee,
      parent: row.parent,
      epicColor: row.epicColor,
      project: FLEET,
    });
    fixture.componentInstance.key.set('FLT-451');
    await tick(0);
    const seeded = [
      pane().querySelector('h2.title')?.textContent?.trim(),
      pane().querySelector('[id$="status-button"]')?.getAttribute('aria-disabled'),
      !!pane().querySelector('app-issue-skeleton.body-only'),
    ];
    release();
    await tick(0);
    expect([...seeded, pane().querySelector('app-issue-skeleton')]).toEqual([
      TWO.title,
      'true',
      true,
      null,
    ]);
  });

  it('keeps a click setting chosen in the head’s menu for the person, says it with Undo, and stays open', async () => {
    const { fixture, gesture, tick } = await render();
    const head = fixture.debugElement.query(By.css('app-preview-head'));
    head.componentInstance.chosen.emit('page');
    await tick(0);
    expect([
      TestBed.inject(ClickChoice).value(),
      TestBed.inject(ToastService).message(),
      gesture.close,
    ]).toEqual([
      'page',
      'A click on an issue now opens its page. Space or Alt-click still shows the preview.',
      expect.objectContaining({ mock: expect.objectContaining({ calls: [] }) }),
    ]);
  });

  it('draws the grip as a separator named for the width, moved by ← → 16, Home and End within its limits, remembered for the person', async () => {
    // A sheet of 1169 beside the sidebar, as at a 1440 window (jsdom lays nothing out).
    const box = Element.prototype.getBoundingClientRect;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      return this.tagName === 'MAIN'
        ? DOMRect.fromRect({ x: 271, y: 0, width: 1169, height: 900 })
        : box.call(this);
    });
    const { fixture, pane, tick } = await render();
    const grip = pane().querySelector<HTMLElement>('.grip')!;
    const press = async (key: string) => {
      grip.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await tick(0);
    };
    const now = () => [grip.getAttribute('aria-valuenow'), pane().style.inlineSize];
    const at = [
      grip.getAttribute('role'),
      grip.getAttribute('aria-orientation'),
      grip.getAttribute('aria-label'),
      grip.getAttribute('aria-valuemin'),
      grip.tabIndex,
      ...now(),
    ];
    await press('ArrowLeft');
    const wider = now();
    await press('ArrowRight');
    await press('ArrowRight');
    const narrower = now();
    await press('End');
    const widest = grip.getAttribute('aria-valuenow');
    await press('Home');
    expect([at, wider, narrower, widest, now(), fixture.componentInstance.widths]).toEqual([
      ['separator', 'vertical', 'Width of the preview', '400', 0, '420', '420px'],
      ['436', '436px'],
      ['404', '404px'],
      grip.getAttribute('aria-valuemax'),
      ['400', '400px'],
      [436, 420, 404, Number(widest), 400],
    ]);
    expect(localStorage.getItem(`wilco.preview-width:${ANNA.user.id}`)).toBe('400');
  });
});

describe('IssuePreview, focus and the keys the review found (issue preview, review 2)', () => {
  afterEach(() => vi.restoreAllMocks());
  const press = (target: Element, key: string, shiftKey = false) => {
    const event = new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it('on close with no row to go back to, puts focus on the view’s h1, never the body', async () => {
    const { fixture, el, pane, tick } = await render({}, { row: false });
    pane().querySelector<HTMLElement>('app-preview-head button')!.focus();
    fixture.componentInstance.key.set(null);
    await tick(0);
    expect(document.activeElement).toBe(el.querySelector('h1'));
  });

  it('opened by a reload with no row, puts focus on the pane’s heading once the issue is drawn', async () => {
    const { pane, tick } = await render({}, { gestured: false, row: false });
    await tick(0);
    expect(document.activeElement).toBe(pane().querySelector('h2.title'));
  });

  it('opened by a reload of a key that is missing, puts focus on the missing state’s heading', async () => {
    const { pane, tick } = await render(
      {
        'GET /issues/FLT-450': {
          status: 404,
          body: { statusCode: 404, code: 'issue_not_found', message: 'Not found.' },
        },
      },
      { gestured: false, row: false },
    );
    await tick(0);
    expect(document.activeElement).toBe(pane().querySelector('app-page-state h2'));
  });

  it('opened by a reload, puts focus on the issue’s link the view draws though it named no origin yet, never the pane’s heading (review 5, point 3)', async () => {
    const { el, tick } = await render({}, { gestured: false, row: false, late: true });
    await tick(0);
    expect(document.activeElement).toBe(el.querySelector('a.late'));
  });

  it('opened by a reload with the row drawn and focus nowhere, puts focus on the row (design, "The address")', async () => {
    const { el, tick } = await render({}, { gestured: false });
    await tick(0);
    expect(document.activeElement).toBe(el.querySelector('a.row'));
  });

  it('says no walk’s sentence for an issue that landed after a later sentence was said (an edge’s), so the later one stands (review 5, point 5)', async () => {
    const { fixture, said, tick, server } = await render();
    await tick(200);
    let release = () => undefined as void;
    const gate = new Promise<void>((done) => (release = done));
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      if (String(input).endsWith('/issues/FLT-451')) await gate;
      return server.fetch(input, init);
    });
    fixture.componentInstance.key.set('FLT-451');
    await tick(0);
    announcePolitely(TestBed.inject(Injector), 'That is the first idea here.');
    await tick(200);
    release();
    await tick(0);
    await fixture.whenStable();
    await tick(200);
    expect(said()).toBe('That is the first idea here.');
  });

  it('leaves Escape to a text field holding typed text, or a combobox with its list open, and closes from an empty one', async () => {
    const { pane, gesture } = await render();
    const field = document.createElement('input');
    field.setAttribute('role', 'combobox');
    pane().querySelector('.body')!.append(field);
    field.value = 'map';
    press(field, 'Escape');
    field.value = '';
    field.setAttribute('aria-expanded', 'true');
    press(field, 'Escape');
    expect(gesture.close).not.toHaveBeenCalled();
    field.setAttribute('aria-expanded', 'false');
    press(field, 'Escape');
    expect(gesture.close).toHaveBeenCalledTimes(1);
  });

  it('leaves Escape to the word of an open hover card (where an issue’s code is): it closes the card, not the frame', async () => {
    const { pane, gesture } = await render();
    const word = document.createElement('button');
    word.setAttribute('data-takes-escape', '');
    pane().querySelector('.body')!.append(word);
    press(word, 'Escape');
    expect(gesture.close).not.toHaveBeenCalled();
    word.removeAttribute('data-takes-escape');
    press(word, 'Escape');
    expect(gesture.close).toHaveBeenCalledTimes(1);
  });

  it('takes Tab past its last control back to the row, and leaves Tab on its first alone', async () => {
    const { el, pane } = await render();
    const all = [...pane().querySelectorAll<HTMLElement>('button, a[href], [tabindex="0"]')].filter(
      (each) => !each.closest('[inert], [hidden]') && each.tabIndex >= 0,
    );
    expect([press(all[0]!, 'Tab'), press(all.at(-1)!, 'Tab')]).toEqual([false, true]);
    expect(document.activeElement).toBe(el.querySelector('a.row'));
  });

  it('goes to the page only once every write on its issue has its answer', async () => {
    let release = () => undefined as void;
    const gate = new Promise<void>((done) => (release = done));
    const { pane, work, gesture, tick, server } = await render({
      'PATCH /issues/FLT-450': ok({ ...ONE, version: ONE.version + 1, title: 'Token expiry' }),
    });
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      if (init?.method === 'PATCH') await gate;
      return server.fetch(input, init);
    });
    const saving = work().injector.get(IssueStore).update({ title: 'Token expiry' });
    pane().querySelector<HTMLButtonElement>('app-preview-head button')!.click();
    await tick(0);
    const before = gesture.toPage.mock.calls.length;
    release();
    await saving;
    await tick(0);
    expect([before, gesture.toPage.mock.calls]).toEqual([0, [['FLT-450']]]);
  });

  it('follows its own issue’s link and a marked link to the page only once every write has its answer, as Open does', async () => {
    let release = () => undefined as void;
    const gate = new Promise<void>((done) => (release = done));
    const { pane, work, gesture, tick, server } = await render({
      'PATCH /issues/FLT-450': ok({ ...ONE, version: ONE.version + 1, title: 'Token expiry' }),
    });
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      if (init?.method === 'PATCH') await gate;
      return server.fetch(input, init);
    });
    const saving = work().injector.get(IssueStore).update({ title: 'Token expiry' });
    for (const [href, marked] of [
      ['/issues/FLT-450', false],
      ['/issues/FLT-12', true],
    ] as const) {
      const link = document.createElement('a');
      link.href = href;
      if (marked) link.setAttribute('data-to-page', '');
      pane().querySelector('.body')!.append(link);
      link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
      link.remove();
    }
    await tick(0);
    const before = gesture.toPage.mock.calls.length;
    release();
    await saving;
    await tick(0);
    expect([before, gesture.toPage.mock.calls]).toEqual([
      0,
      [
        ['FLT-450', undefined],
        ['FLT-12', undefined],
      ],
    ]);
  });
});

// Issue preview plan, task 3.1: the board's modal, the same head and container in a CDK dialog over the veil.
describe('IssuePreview, the board’s modal (issue preview plan, task 3.1)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelector('.cdk-overlay-container')?.replaceChildren();
  });
  const modal = () => document.querySelector<HTMLElement>('.wl-issue-modal section.modal');
  const dialogOf = () => document.querySelector<HTMLElement>('.wl-issue-modal [role="dialog"]');
  const byId = (id: string | null | undefined) => (id ? document.getElementById(id) : null);

  it('opens a modal dialog over the veil, named and described, focus on the dialog element, the issue drawn by the page’s container', async () => {
    const { pane, tick, said } = await render({}, { frame: 'modal' });
    await tick(200);
    const dialog = dialogOf()!;
    expect([
      dialog.getAttribute('aria-modal'),
      byId(dialog.getAttribute('aria-labelledby'))?.textContent,
      byId(dialog.getAttribute('aria-describedby'))?.textContent,
      document.activeElement === modal(),
      modal()?.hasAttribute('data-key-holder'),
      modal()?.querySelector('app-issue-work h2.title')?.textContent?.trim(),
      modal()?.querySelector('app-preview-head .walk')?.textContent?.replace(/\s+/g, ''),
      !!document.querySelector('.cdk-overlay-backdrop.wl-veil'),
      pane().querySelector('app-issue-work'),
      said(),
    ]).toEqual([
      'true',
      'Preview of FLT-450',
      'J and K walk, Escape closes it.',
      true,
      true,
      ONE.title,
      'JKwalk←→lanes',
      true,
      null,
      '',
    ]);
  });

  it('walks in the same dialog and the same container, saying the walk', async () => {
    const { fixture, tick, said } = await render({}, { frame: 'modal' });
    await tick(200);
    const before = modal()!.querySelector('app-issue-work');
    fixture.componentInstance.key.set('FLT-451');
    await tick(0);
    await fixture.whenStable();
    await tick(200);
    expect([
      document.querySelectorAll('.wl-issue-modal').length,
      modal()!.querySelector('app-issue-work') === before,
      modal()!.querySelector('h2.title')?.textContent?.trim(),
      said(),
    ]).toEqual([1, true, TWO.title, `Preview of FLT-451, ${TWO.title}.`]);
  });

  it('closes on Escape only when no field is open, on the veil’s click, and not on a press that travelled', async () => {
    const { tick, escape, gesture, fixture } = await render({}, { frame: 'modal' });
    await tick(200);
    void fixture;
    const editor = getDebugNode(modal()!.querySelector('app-issue-work'))!.injector.get(
      IssueEditor,
    );
    editor.editTitle(ONE.title);
    escape(modal()!);
    expect(gesture.close).not.toHaveBeenCalled();
    editor.closeTitle();
    escape(modal()!);
    expect(gesture.close).toHaveBeenCalledTimes(1);
    const veil = document.querySelector<HTMLElement>('.cdk-overlay-backdrop')!;
    const press = (x: number) => {
      veil.dispatchEvent(
        new PointerEvent('pointerdown', { clientX: 10, clientY: 10, bubbles: true }),
      );
      veil.dispatchEvent(new MouseEvent('click', { clientX: x, clientY: 10, bubbles: true }));
    };
    press(40);
    expect(gesture.close).toHaveBeenCalledTimes(1);
    press(12);
    expect(gesture.close).toHaveBeenCalledTimes(2);
  });

  it('on close sinks out with focus on the origin, keeps its container until its writes answer, then the dialog goes', async () => {
    let release = () => undefined as void;
    const gate = new Promise<void>((done) => (release = done));
    const { fixture, el, tick, server } = await render(
      {
        'PATCH /issues/FLT-450': ok({
          ...ONE,
          version: ONE.version + 1,
          title: 'Token expiry later',
        }),
      },
      { frame: 'modal' },
    );
    await tick(200);
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      if (init?.method === 'PATCH') await gate;
      return server.fetch(input, init);
    });
    const saving = getDebugNode(modal()!.querySelector('app-issue-work'))!
      .injector.get(IssueStore)
      .update({ title: 'Token expiry later' });
    fixture.componentInstance.key.set(null);
    await tick(0);
    expect([
      modal()?.classList.contains('out'),
      modal()?.hasAttribute('inert'),
      document.querySelector<HTMLElement>('.wl-issue-modal')?.inert,
      document.activeElement === el.querySelector('a.row'),
      !!dialogOf(),
      fixture.componentInstance.closed,
    ]).toEqual([true, true, true, true, true, []]);
    release();
    await saving;
    await tick(200);
    await fixture.whenStable();
    expect([
      fixture.componentInstance.changed,
      !!dialogOf(),
      fixture.componentInstance.closed,
    ]).toEqual([['Token expiry later'], false, [true]]);
  });

  it('draws the app’s toast inside the modal while it is open, so its Undo is seen, pressed and reached by Tab; not while it closes (review 5)', async () => {
    const { fixture, tick } = await render({}, { frame: 'modal' });
    await tick(200);
    const run = vi.fn();
    TestBed.inject(ToastService).show('Removed the link to FLT-451.', 'done', undefined, {
      label: 'Undo',
      run,
    });
    await tick(0);
    const toast = document.querySelector<HTMLElement>('.wl-issue-modal app-toasts .toast');
    const undo = [...(toast?.querySelectorAll('button') ?? [])].find(
      (each) => each.textContent?.trim() === 'Undo',
    );
    undo?.click();
    const inDialog = !!toast?.closest('[role="dialog"]');
    fixture.componentInstance.key.set(null);
    await tick(0);
    expect([
      toast?.querySelector('p')?.textContent,
      inDialog,
      run.mock.calls.length,
      !!document.querySelector('.wl-issue-modal app-toasts'),
    ]).toEqual(['Removed the link to FLT-451.', true, 1, false]);
  });

  it('goes to the page on Enter on the dialog element', async () => {
    const { tick, gesture } = await render({}, { frame: 'modal' });
    await tick(200);
    modal()!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    await tick(0);
    expect(gesture.toPage).toHaveBeenCalledWith('FLT-450');
  });
});

describe('IssuePreview, the board’s modal (issue preview, review 3)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelector('.cdk-overlay-container')?.replaceChildren();
  });
  const modal = () => document.querySelector<HTMLElement>('.wl-issue-modal section.modal');
  const dialogOf = () => document.querySelector<HTMLElement>('.wl-issue-modal [role="dialog"]');
  const press = (target: Element, key: string, init: KeyboardEventInit = {}) =>
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
    );
  /** A held save on FLT-450's title: `release` lets its answer through. */
  async function holding() {
    let release = () => undefined as void;
    const gate = new Promise<void>((done) => (release = done));
    const view = await render(
      {
        'PATCH /issues/FLT-450': ok({
          ...ONE,
          version: ONE.version + 1,
          title: 'Token expiry later',
        }),
      },
      { frame: 'modal' },
    );
    await view.tick(200);
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      if (init?.method === 'PATCH') await gate;
      return view.server.fetch(input, init);
    });
    const saving = getDebugNode(modal()!.querySelector('app-issue-work'))!
      .injector.get(IssueStore)
      .update({ title: 'Token expiry later' });
    return { ...view, saving, release: () => release() };
  }

  it('scrolls its body with ↑ ↓, Page Up/Down, Space and Home/End on the dialog element, as the browser would', async () => {
    const { tick } = await render({}, { frame: 'modal' });
    await tick(200);
    const body = modal()!.querySelector<HTMLElement>('.modal-body')!;
    let top = 0;
    Object.defineProperties(body, {
      clientHeight: { value: 400 },
      scrollHeight: { value: 2000 },
      scrollTop: { get: () => top, set: (value: number) => (top = value) },
    });
    const after = (key: string, init?: KeyboardEventInit) => {
      const taken = !press(modal()!, key, init);
      return [taken, top];
    };
    expect([
      after('PageDown'),
      after('ArrowDown'),
      after(' '),
      after('ArrowUp'),
      after(' ', { shiftKey: true }),
      after('PageUp'),
      after('End'),
      after('Home'),
    ]).toEqual([
      [true, 360],
      [true, 400],
      [true, 760],
      [true, 720],
      [true, 360],
      [true, 0],
      [true, 2000],
      [true, 0],
    ]);
  });

  it('reopened while closing with a save in flight, keeps the same dialog and container: the answer is handed on, and the next close says it changed', async () => {
    const errors = vi.spyOn(console, 'error');
    const { fixture, tick, saving, release } = await holding();
    const before = modal()!.querySelector('app-issue-work');
    fixture.componentInstance.key.set(null);
    await tick(100);
    // jsdom: CDK dropped the dialog element's tabindex on blur (see the walk's case below).
    modal()!.tabIndex = -1;
    fixture.componentInstance.key.set('FLT-451');
    await tick(0);
    release();
    await saving;
    await tick(200);
    await fixture.whenStable();
    await tick(200);
    const shown = [
      fixture.componentInstance.changed,
      document.querySelectorAll('.wl-issue-modal').length,
      modal()!.querySelector('app-issue-work') === before,
      modal()!.classList.contains('out'),
      document.querySelector<HTMLElement>('.wl-issue-modal')!.inert,
      document.activeElement === modal(),
      document
        .querySelector('.cdk-overlay-backdrop')
        ?.classList.contains('cdk-overlay-backdrop-showing'),
      modal()!.querySelector('h2.title')?.textContent?.trim(),
      [...fixture.componentInstance.closed],
    ];
    fixture.componentInstance.key.set(null);
    await tick(400);
    await fixture.whenStable();
    expect([...shown, fixture.componentInstance.closed, !!dialogOf()]).toEqual([
      ['Token expiry later'],
      1,
      true,
      false,
      false,
      true,
      true,
      TWO.title,
      [],
      [true],
      false,
    ]);
    expect(errors).not.toHaveBeenCalled();
  });

  it('gives the app back to screen readers as it starts to close, and hides it again when reopened', async () => {
    const { fixture, tick, saving, release } = await holding();
    const hidden = () =>
      [...document.body.children].filter((each) => each.getAttribute('aria-hidden') === 'true')
        .length;
    const open = hidden();
    fixture.componentInstance.key.set(null);
    await tick(0);
    const closing = hidden();
    fixture.componentInstance.key.set('FLT-450');
    await tick(0);
    const reopened = hidden();
    release();
    await saving;
    await tick(200);
    expect([open > 0, closing, reopened]).toEqual([true, 0, open]);
  });

  it('on a walk, moves focus on one of the issue’s parts to the dialog element, never the body', async () => {
    const { fixture, tick } = await render({}, { frame: 'modal' });
    await tick(200);
    modal()!.querySelector<HTMLElement>('.modal-body button')!.focus();
    // jsdom lays nothing out, so CDK took the dialog element for unfocusable and dropped its tabindex on blur; a browser keeps it.
    modal()!.tabIndex = -1;
    fixture.componentInstance.key.set('FLT-451');
    await tick(0);
    await fixture.whenStable();
    await tick(200);
    expect(document.activeElement === modal()).toBe(true);
  });

  it('replaces the board’s waiting surface without motion: the box and the veil stand at once', async () => {
    const { tick } = await render({}, { frame: 'modal', waited: true });
    await tick(0);
    const veil = document.querySelector('.cdk-overlay-backdrop')!;
    expect([
      modal()!.classList.contains('still'),
      veil.classList.contains('still'),
      veil.classList.contains('cdk-overlay-backdrop-showing'),
    ]).toEqual([true, true, true]);
  });

  it('is placed again by the rule when the window changes', async () => {
    const { tick } = await render({}, { frame: 'modal' });
    await tick(200);
    const panel = document.querySelector<HTMLElement>('.wl-issue-modal')!;
    const before = panel.style.height;
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(500);
    window.dispatchEvent(new Event('resize'));
    await tick(50);
    expect([before === '468px', panel.style.height]).toEqual([false, '468px']);
  });
});

describe('IssuePreview, the backlog’s pick-up and a pane over an issue page (issue preview plan, tasks 4a.1 and 4a.2)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('closes at once, with no fade, when the close is a pick-up’s (design call 43); an ordinary close still fades', async () => {
    const { fixture, pane, gesture, tick } = await render();
    gesture.takeAbrupt.mockReturnValueOnce(true);
    fixture.componentInstance.key.set(null);
    await tick(0);
    const abrupt = [pane().classList.contains('out'), pane().classList.contains('still')];
    fixture.componentInstance.key.set('FLT-450');
    await tick(0);
    fixture.componentInstance.key.set(null);
    await tick(0);
    expect([abrupt, pane().classList.contains('still')]).toEqual([[true, true], false]);
  });

  it('reopened by a gesture while a pick-up’s close waits for a save, runs its opening again, never left still or out', async () => {
    let release = () => undefined as void;
    const gate = new Promise<void>((done) => (release = done));
    const { fixture, pane, work, gesture, tick, server } = await render({
      'PATCH /issues/FLT-450': ok({ ...ONE, version: ONE.version + 1, title: 'Token expiry' }),
    });
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      if (init?.method === 'PATCH') await gate;
      return server.fetch(input, init);
    });
    const saving = work().injector.get(IssueStore).update({ title: 'Token expiry' });
    gesture.takeAbrupt.mockReturnValueOnce(true);
    fixture.componentInstance.key.set(null);
    await tick(0);
    const closing = [pane().classList.contains('out'), pane().classList.contains('still')];
    fixture.componentInstance.key.set('FLT-450');
    await tick(0);
    release();
    await saving;
    await tick(0);
    await fixture.whenStable();
    expect([
      closing,
      pane().classList.contains('out'),
      pane().classList.contains('still'),
      pane().hasAttribute('inert'),
      fixture.componentInstance.closed,
    ]).toEqual([[true, true], false, false, false, []]);
  });

  it('leaves a pick-up’s at-once close to the pane: the board’s modal never asks for it and still sinks out', async () => {
    const { fixture, gesture, tick } = await render({}, { frame: 'modal' });
    await tick(200);
    const modal = document.querySelector<HTMLElement>('.wl-issue-modal section.modal')!;
    fixture.componentInstance.key.set(null);
    await tick(0);
    expect([
      gesture.takeAbrupt.mock.calls.length,
      modal.classList.contains('out'),
      modal.classList.contains('still'),
    ]).toEqual([0, true, false]);
    document.querySelector('.cdk-overlay-container')?.replaceChildren();
  });

  it('sends a link to the issue page it lies over to that page, never into the frame (design call 40)', async () => {
    const { fixture, pane, gesture, tick } = await render();
    fixture.componentInstance.hostKey.set('FLT-300');
    await tick(0);
    const link = document.createElement('a');
    link.href = '/issues/FLT-300';
    pane().querySelector('.body')!.append(link);
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
    await tick(0);
    expect([gesture.follow.mock.calls, gesture.toPage.mock.calls]).toEqual([
      [],
      [['FLT-300', undefined]],
    ]);
  });
});

describe('IssuePreview, the pane under the view’s header (issue preview, integration 3 and 4a)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('docks again when the line it stands under comes or goes while it is open (the backlog’s Showing line)', async () => {
    const rect = (top: number, bottom: number) =>
      ({
        top,
        bottom,
        left: 256,
        right: 1432,
        width: 1176,
        height: bottom - top,
        x: 256,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.tagName === 'MAIN') return rect(8, 892);
      if (this.tagName === 'H1') return rect(40, 124);
      if (this.matches('a.row')) return rect(124, 172);
      return rect(0, 0);
    });
    const { fixture, pane, tick } = await render({}, { under: 'h1' });
    const top = () => pane().style.getPropertyValue('--pane-top');
    const before = top();
    fixture.componentInstance.under.set('h1, a.row');
    await tick(0);
    await tick(20);
    const shown = top();
    fixture.componentInstance.under.set('h1');
    await tick(0);
    await tick(20);
    expect([before, shown, top()]).toEqual(['124px', '172px', '124px']);
  });

  it('starts under the elements the view names, square at its top there, and flush with the sheet’s top, rounded, without them', async () => {
    const rect = (top: number, bottom: number) =>
      ({
        top,
        bottom,
        left: 256,
        right: 1432,
        width: 1176,
        height: bottom - top,
        x: 256,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.tagName === 'MAIN') return rect(8, 892);
      if (this.tagName === 'H1') return rect(40, 140);
      return rect(0, 0);
    });
    const docked = (pane: HTMLElement) => [
      pane.style.getPropertyValue('--pane-top'),
      pane.style.getPropertyValue('--pane-corner-top'),
    ];
    const under = await render({}, { under: 'h1' });
    const withHeader = docked(under.pane());
    TestBed.resetTestingModule();
    const plain = await render();
    expect([withHeader, docked(plain.pane())]).toEqual([
      ['140px', '0'],
      ['8px', 'var(--radius-sheet)'],
    ]);
  });
});

describe('IssuePreview on the Ideas list (issue preview plan, task 4b.3)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('names the region and the head’s Open for the idea, takes the width it is fitted to with no grip, and takes Tab from the row’s roving controls into it, never from a field the row opened', async () => {
    // A sheet of 1169 beside the sidebar, as at a 1440 window, so the person's own width has its grip.
    const box = Element.prototype.getBoundingClientRect;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      return this.tagName === 'MAIN'
        ? DOMRect.fromRect({ x: 271, y: 0, width: 1169, height: 900 })
        : box.call(this);
    });
    const { fixture, el, pane, tick } = await render();
    // The person's own width has its grip; a fitted one has none (review of delivery 4b).
    const gripped = pane().querySelector('.grip') !== null;
    fixture.componentInstance.idea.set(true);
    fixture.componentInstance.fitted.set(500);
    fixture.componentInstance.originRow = el.querySelector<HTMLElement>('.idea-row');
    fixture.componentInstance.key.set(null);
    await tick(400);
    fixture.componentInstance.key.set('FLT-451');
    await tick(200);
    await fixture.whenStable();
    // A field the row opened (its composer) keeps its own Tab.
    const say = el.querySelector<HTMLElement>('.idea-row .say')!;
    say.focus();
    const typing = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    say.dispatchEvent(typing);
    const update = el.querySelector<HTMLElement>('.idea-row .update')!;
    update.focus();
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    update.dispatchEvent(tab);
    expect([
      pane().getAttribute('aria-label'),
      pane().querySelector('app-preview-head .open button')?.textContent?.trim(),
      pane().style.inlineSize,
      gripped,
      pane().querySelector('.grip'),
      typing.defaultPrevented,
      tab.defaultPrevented,
      pane().contains(document.activeElement),
    ]).toEqual(['Preview of the idea', 'Open the idea', '500px', true, null, false, true, true]);
  });
});

// Polish 2, point 2: one "⋯" in a frame. The key line draws none; the issue's own items stand in the head's menu after the click setting, under a separator, with the page's words and behaviour.
describe('IssuePreview, one “More” in a frame (polish 2, point 2)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelector('.cdk-overlay-container')?.replaceChildren();
  });
  const dialogButton = (name: string) =>
    [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
      (button) => button.textContent?.trim() === name,
    );
  const confirm = () =>
    [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].find((each) =>
      each.querySelector('h2')?.textContent?.includes('Delete'),
    ) ?? null;
  /** The head's "More for the preview" in the frame `root`, opened: its menu's parts in order. */
  async function openMenu(root: () => HTMLElement | null) {
    const more = root()!.querySelector<HTMLButtonElement>(
      'app-preview-head button[aria-label="More for the preview"]',
    )!;
    more.click();
    await vi.waitFor(() => expect(document.querySelector('[role="menu"]')).not.toBeNull());
    const menu = document.querySelector<HTMLElement>('[role="menu"]')!;
    const parts = [
      ...menu.querySelectorAll<HTMLElement>(
        '[role="menuitemradio"], [role="separator"], [role="menuitem"]',
      ),
    ].map((part) => (part.getAttribute('role') === 'separator' ? '—' : part.textContent!.trim()));
    return { more, menu, parts };
  }

  for (const frame of ['pane', 'modal'] as const) {
    it(`in the ${frame}, draws no “⋯” on the key line and holds Delete issue… in the head’s menu after the setting, under a separator`, async () => {
      const { pane, tick } = await render({}, { frame });
      await tick(200);
      const root = () =>
        frame === 'pane'
          ? pane()
          : document.querySelector<HTMLElement>('.wl-issue-modal section.modal');
      expect(root()!.querySelector('app-issue-header .keyline button.more')).toBeNull();
      expect(root()!.querySelectorAll('button[aria-label^="More for"]').length).toBe(1);
      const { parts } = await openMenu(root);
      expect(parts).toEqual(['Shows a preview', 'Opens the page', '—', 'Delete issue…']);
    });
  }

  it('asks the page’s confirm from the head’s Delete issue…; Cancel gives focus back to the head’s “⋯”; Delete deletes, closes the frame and says it with Undo', async () => {
    const { pane, tick, gesture, server, fixture } = await render({
      'DELETE /issues/FLT-450': { status: 204 },
    });
    document.body.append(fixture.nativeElement);
    await tick(200);
    const { more } = await openMenu(pane);
    document.querySelector<HTMLButtonElement>('[role="menuitem"]')!.click();
    await vi.waitFor(() => expect(document.activeElement).toBe(dialogButton('Cancel')));
    expect(confirm()?.querySelector('h2')?.textContent?.trim()).toBe('Delete FLT-450?');
    dialogButton('Cancel')!.click();
    await vi.waitFor(() => expect(confirm()).toBeNull());
    await fixture.whenStable();
    expect([
      document.activeElement === more,
      server.calls.some((c) => c.method === 'DELETE'),
    ]).toEqual([true, false]);

    await openMenu(pane);
    document.querySelector<HTMLButtonElement>('[role="menuitem"]')!.click();
    await vi.waitFor(() => expect(dialogButton('Delete issue')).toBeTruthy());
    dialogButton('Delete issue')!.click();
    await vi.waitFor(() => expect(confirm()).toBeNull());
    await tick(0);
    await fixture.whenStable();
    const current = TestBed.inject(ToastService).current();
    expect([
      server.calls.filter((c) => c.method === 'DELETE').map((c) => c.path),
      gesture.close.mock.calls.length,
      current && [current.text, current.action?.label],
    ]).toEqual([['/issues/FLT-450'], 1, ['FLT-450 deleted.', 'Undo']]);
  });

  // Minors line 275: Enter in an overlay that is no picker of the frame (a modal dialog: the confirm, ⌘K) is no pick, so the focus it gives back to a trigger in the frame stays there.
  it('takes Enter in a modal dialog for no pick: focus given back to the “⋯” stays on it', async () => {
    const { pane, tick, fixture } = await render({});
    document.body.append(fixture.nativeElement);
    await tick(200);
    const { more } = await openMenu(pane);
    document.querySelector<HTMLButtonElement>('[role="menuitem"]')!.click();
    await vi.waitFor(() => expect(document.activeElement).toBe(dialogButton('Cancel')));
    dialogButton('Cancel')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    // A dialog that acts on the key (⌘K) closes and gives focus back where it was.
    more.focus();
    await tick(0);
    expect(document.activeElement).toBe(more);
    // The confirm closed before the test ends: its answer gives focus back while the view still lives.
    dialogButton('Cancel')!.click();
    await tick(0);
  });

  it('offers no Delete issue… and no separator to a Member: the head’s menu is the setting alone', async () => {
    const { pane, tick } = await render({ 'GET /projects/FLT': ok({ ...FLEET, role: 'Member' }) });
    await tick(200);
    const { parts } = await openMenu(pane);
    expect(parts).toEqual(['Shows a preview', 'Opens the page']);
  });
});

// For you plan, task 4b.2: the @ picker in a frame, whose Escape is the picker's first.
describe('IssuePreview, the @ picker in the pane and the modal (For you plan, task 4b.2)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelector('.cdk-overlay-container')?.replaceChildren();
  });

  for (const frame of ['pane', 'modal'] as const)
    it(`in the ${frame}, Escape closes the picker only: the composer, what was typed and the frame stay`, async () => {
      TestBed.overrideProvider(DESCRIPTION_EDITOR, {
        useValue: () => Promise.resolve(DescriptionEditor),
      });
      const { tick, el, gesture, escape } = await render(
        {
          'GET /projects/FLT/people': ok([PEOPLE.anna, PEOPLE.piotr]),
          'GET /users': ok([]),
        },
        { frame },
      );
      await tick(200);
      const holder =
        frame === 'pane'
          ? el.querySelector<HTMLElement>('.wl-issue-preview section')!
          : document.querySelector<HTMLElement>('.wl-issue-modal section.modal')!;
      const editor = getDebugNode(holder.querySelector('app-issue-work'))!.injector.get(
        IssueEditor,
      );
      editor.openComposer();
      const text = await vi.waitFor(() => {
        const found = holder.querySelector<HTMLElement & { editor: Editor }>('.ProseMirror');
        expect(found).not.toBeNull();
        return found!;
      });
      // The other frame's case left its draft for this key.
      text.editor.commands.clearContent();
      // Typed where the caret is: the picker opens only in the focused text.
      text.editor.view.focus();
      for (const char of '@an') {
        const { state } = text.editor.view;
        text.editor.view.dispatch(state.tr.insertText(char, state.selection.from));
      }
      await tick(0);
      expect(
        document.querySelector('app-mention-picker [role="option"]')?.textContent?.trim(),
      ).toBe('Anna K.');
      escape(text);
      await tick(0);
      expect([
        document.querySelector('app-mention-picker'),
        editor.composerOpen(),
        text.editor.state.doc.textContent,
        gesture.close.mock.calls.length,
      ]).toEqual([null, true, '@an', 0]);
    });
});

// Flow fixes 2026-12-18, item 1: after a pick in the frame, J and K walk at once. The pickers' triggers keep their letters (`page-keys.ts`), so a pick hands focus to the frame itself; Escape and Tab leave it on the trigger.
describe('IssuePreview, a pick in the frame (flow fixes 2026-12-18)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelector('.cdk-overlay-container')?.replaceChildren();
  });

  for (const frame of ['pane', 'modal'] as const)
    it(`in the ${frame}, a pick gives focus to the frame, where J and K walk; Escape leaves it on the trigger`, async () => {
      // The dialog's element keeps its tabindex as in a browser: jsdom draws nothing, so the CDK would think it unfocusable and take the tabindex away on its first blur.
      vi.spyOn(InteractivityChecker.prototype, 'isFocusable').mockReturnValue(true);
      const { tick, el } = await render(
        { 'PATCH /issues/FLT-450': ok({ ...ONE, version: ONE.version + 1, priority: 'low' }) },
        { frame },
      );
      await tick(200);
      const holder =
        frame === 'pane'
          ? el.querySelector<HTMLElement>('.wl-issue-preview section')!
          : document.querySelector<HTMLElement>('.wl-issue-modal section.modal')!;
      const trigger = () =>
        [...holder.querySelectorAll('dt')]
          .find((each) => each.textContent?.trim() === 'Priority')!
          .nextElementSibling!.querySelector<HTMLElement>('button[aria-haspopup="listbox"]')!;
      trigger().click();
      await tick(0);
      // Highest, High, Medium, Low, Lowest: Low.
      document.querySelectorAll<HTMLElement>('[role="option"]')[3]!.click();
      await tick(0);
      expect(document.activeElement).toBe(holder);
      trigger().click();
      await tick(0);
      document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          keyCode: 27,
          bubbles: true,
          cancelable: true,
        }),
      );
      await tick(0);
      expect(document.activeElement).toBe(trigger());
    });
});
