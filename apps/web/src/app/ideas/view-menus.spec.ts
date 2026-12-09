import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { IdeasBoard, Me, PutBoardView } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { fakeClock } from '../ui/atoms/testing';
import { IdeasPage } from './ideas-page';
import { DEFAULT_VIEW, IDEA_FIELDS, IDEA_PEOPLE, ideasBoard } from './testing';
import { ViewMenus } from './view-menus';

const F = IDEA_FIELDS;
const words = (each: Element | null | undefined) => each?.textContent?.replace(/\s+/g, ' ').trim();
const overlay = () => document.querySelector('.cdk-overlay-container');
const radios = () => [
  ...(overlay()?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []),
];

@Component({
  imports: [ViewMenus],
  template: `
    <app-idea-view-menus
      [board]="board()"
      [add]="add"
      [saveOptions]="save"
      (changed)="changes.push($event)"
    />
  `,
})
class Host {
  readonly board = signal<IdeasBoard>(ideasBoard());
  readonly changes: PutBoardView[] = [];
  readonly add = () => Promise.resolve({ ok: false as const, say: null, errors: {} });
  readonly save = () => Promise.resolve({ ok: false as const, say: null, errors: {} });
}

async function controls(board = ideasBoard()) {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.board.set(board);
  const el = fixture.nativeElement as HTMLElement;
  document.body.append(el);
  await fixture.whenStable();
  const settle = () => fixture.whenStable();
  const button = (name: RegExp) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find((each) =>
      name.test(words(each) ?? ''),
    )!;
  return { fixture, el, settle, button, host: fixture.componentInstance };
}

describe('ViewMenus', () => {
  afterEach(() => {
    overlay()?.replaceChildren();
    document
      .querySelectorAll('app-idea-view-menus')
      .forEach((each) => each.parentElement?.remove());
  });

  it('draws Group and Sort as quiet text buttons with their value in semibold, then Columns', async () => {
    const { el, button } = await controls();
    expect(words(button(/^Group/))).toBe('Group: Horizon');
    expect(words(button(/^Group/).querySelector('b'))).toBe('Horizon');
    expect(words(button(/^Sort/))).toBe('Sort: Our order');
    expect(words(button(/^Sort/).querySelector('b'))).toBe('Our order');
    expect(words(button(/^Columns/))).toBe('Columns');
    expect(button(/^Columns/).getAttribute('aria-haspopup')).toBe('dialog');
    expect(el.querySelector('app-filter-pill')).toBeNull();
  });

  it('caps a menu to the room on the side it opens to, inside the window’s 16 px margin', async () => {
    const { button, settle } = await controls();
    const { top, bottom } = button(/^Group/).getBoundingClientRect();
    button(/^Group/).click();
    await settle();
    const panel = overlay()!.querySelector<HTMLElement>('.wl-menu-panel')!;
    expect(panel.style.getPropertyValue('--menu-room')).toBe(
      `${Math.max(window.innerHeight - bottom, top) - 24}px`,
    );
  });

  it('groups by the board’s list and person fields, stage, owner or health, or not at all; never by a field an idea could be in twice', async () => {
    const { button, settle, host } = await controls();
    button(/^Group/).click();
    await settle();
    expect(radios().map(words)).toEqual([
      'Horizon',
      'Owner',
      'Stage',
      'Health',
      'Impact',
      'Effort',
      'Category',
      'Confidence',
      'Area',
      'Nothing',
    ]);
    expect(radios()[0]!.getAttribute('aria-checked')).toBe('true');
    radios()[8]!.click();
    await settle();
    expect(host.changes).toEqual([{ ...DEFAULT_VIEW, group: `field:${F.area.id}` }]);
  });

  it('sorts by our order, the built-ins with their directions and each shown field, a scale both ways; out of our order it says how to move ideas by hand', async () => {
    const { button, settle, host, fixture } = await controls();
    button(/^Sort/).click();
    await settle();
    expect(radios().map(words)).toEqual([
      'Our order',
      'Health, worst first',
      'Delivery, furthest first',
      'Latest update, newest first',
      'Title',
      'Updated, newest first',
      'Impact, highest first',
      'Impact, lowest first',
      'Effort, highest first',
      'Effort, lowest first',
      'Horizon',
    ]);
    expect(overlay()?.textContent).not.toContain('Back to our order to move ideas by hand');
    radios()[9]!.click();
    await settle();
    expect(host.changes.at(-1)).toEqual({ ...DEFAULT_VIEW, sort: `field:${F.effort.id}:reverse` });
    overlay()?.replaceChildren();
    fixture.componentInstance.board.set(
      ideasBoard({ view: { ...DEFAULT_VIEW, sort: `field:${F.effort.id}:reverse`, mine: true } }),
    );
    await settle();
    expect(words(button(/^Sort/))).toBe('Sort: Effort, lowest first');
    button(/^Sort/).click();
    await settle();
    expect(overlay()?.textContent).toContain('Back to our order to move ideas by hand');
  });

  it('keeps a sort on a field no longer shown as a column named and chosen', async () => {
    const view = { ...DEFAULT_VIEW, sort: `field:${F.target.id}`, mine: true };
    const { button, settle } = await controls(ideasBoard({ view }));
    expect(words(button(/^Sort/))).toBe('Sort: Target');
    button(/^Sort/).click();
    await settle();
    expect(
      radios().find((each) => each.getAttribute('aria-checked') === 'true')?.textContent,
    ).toContain('Target');
  });

  it('at 390 holds the three in one View menu: Group by, Sort, then Columns', async () => {
    const { el, settle, host } = await controls();
    const view = el.querySelector<HTMLButtonElement>('button.view')!;
    expect(words(view)).toBe('View');
    view.click();
    await settle();
    const menu = overlay()!;
    expect(words(menu.querySelector('[aria-label="Group by"]'))).toContain('Horizon');
    expect(words(menu.querySelector('[aria-label="Sort"]'))).toContain('Our order');
    const columns = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (each) => words(each) === 'Columns…',
    );
    expect(columns).toBeDefined();
    [...menu.querySelectorAll<HTMLElement>('[role="menuitemradio"]')]
      .find((each) => words(each) === 'Title')!
      .click();
    await settle();
    expect(host.changes.at(-1)).toEqual({ ...DEFAULT_VIEW, sort: 'title' });
  });
});

const SAVED = (view: Partial<PutBoardView>, mine = true): Reply => ({
  status: 200,
  body: { ...DEFAULT_VIEW, ...view, mine },
});
const ON_BOARD: Me = { ...ANNA, ideasBoard: { key: 'IDEA', onBoard: true, archived: false } };
const READER: Me = { ...PIOTR, ideasBoard: { key: 'IDEA', onBoard: false, archived: false } };

async function page(
  ideas: IdeasBoard | readonly Reply[] = ideasBoard(),
  more: Record<string, Reply | readonly Reply[]> = {},
  me: Me = ON_BOARD,
) {
  const server = fakeServer({
    'GET /ideas': Array.isArray(ideas) ? ideas : { status: 200, body: ideas },
    ...more,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: SessionClient,
        useValue: { me: () => Promise.resolve(me), signOut: () => Promise.resolve(true) },
      },
    ],
  });
  await TestBed.inject(SessionStore).load();
  await TestBed.inject(Router).navigateByUrl('/');
  const fixture = TestBed.createComponent(IdeasPage);
  const el = fixture.nativeElement as HTMLElement;
  document.body.append(el);
  await fixture.whenStable();
  const toasts = TestBed.inject(ToastService);
  const button = (name: RegExp) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find((each) =>
      name.test(words(each) ?? ''),
    );
  const pick = async (menu: RegExp, choice: string, settle = () => fixture.whenStable()) => {
    button(menu)!.click();
    await settle();
    radios()
      .find((each) => words(each) === choice)!
      .click();
    await settle();
  };
  const heads = () => [...el.querySelectorAll('section[data-group] .gname')].map(words);
  const puts = () => server.calls.filter((call) => call.method === 'PUT');
  return { fixture, el, server, toasts, button, pick, heads, puts };
}

describe('the person’s view, kept on the server', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    overlay()?.replaceChildren();
    document.querySelectorAll('app-ideas-page').forEach((each) => each.remove());
  });

  it('draws a change at once and sends only the last one, 400 ms after it, then repaints from the answer: the line says it is your view', async () => {
    const { fixture, el, pick, puts, heads } = await page(ideasBoard(), {
      'PUT /ideas/view': SAVED({ group: 'stage', sort: 'title' }),
    });
    const step = fakeClock(fixture);
    await pick(/^Group/, 'Stage', () => step(0));
    await pick(/^Sort/, 'Title', () => step(0));
    expect(heads()[0]).toBe('New, waiting to be looked at');
    expect(el.textContent).not.toContain('Your view.');
    await step(399);
    expect(puts()).toEqual([]);
    await step(1);
    expect(puts()).toEqual([
      {
        method: 'PUT',
        path: '/ideas/view',
        body: { ...DEFAULT_VIEW, group: 'stage', sort: 'title' },
      },
    ]);
    await step(0);
    await vi.waitFor(() =>
      expect(el.querySelector('app-ideas-showing')?.textContent).toContain('Your view.'),
    );
    expect(words(el.querySelector('app-idea-view-menus button'))).toBe('Group: Stage');
  });

  it('says a failed save and puts the controls back to the view the server kept', async () => {
    const { fixture, el, pick, toasts, heads } = await page(ideasBoard(), {
      'PUT /ideas/view': 'offline',
    });
    const show = vi.spyOn(toasts, 'show');
    const step = fakeClock(fixture);
    await pick(/^Group/, 'Stage', () => step(0));
    await step(400);
    await vi.waitFor(() =>
      expect(show).toHaveBeenCalledWith('Your view was not kept. Try again.', 'failure'),
    );
    expect(words(el.querySelector('app-idea-view-menus button'))).toBe('Group: Horizon');
    expect(heads()[0]).toBe('Now');
    expect(el.textContent).not.toContain('Your view.');
  });

  it('says the board is archived when an own view is refused for it, and puts the controls back', async () => {
    const { fixture, el, pick, toasts } = await page(ideasBoard(), {
      'PUT /ideas/view': {
        status: 409,
        body: { statusCode: 409, code: 'project_archived', message: 'archived' },
      },
    });
    const show = vi.spyOn(toasts, 'show');
    const step = fakeClock(fixture);
    await pick(/^Group/, 'Stage', () => step(0));
    await step(400);
    await vi.waitFor(() =>
      expect(show).toHaveBeenCalledWith(
        'The Ideas board is archived: your view stays as it was.',
        'failure',
      ),
    );
    expect(words(el.querySelector('app-idea-view-menus button'))).toBe('Group: Horizon');
  });

  it('says the board is archived when a reset is refused for it, and keeps the view’s line', async () => {
    const mine = ideasBoard({ view: { ...DEFAULT_VIEW, group: 'stage', mine: true } });
    const { el, button, toasts } = await page(mine, {
      'DELETE /ideas/view': {
        status: 409,
        body: { statusCode: 409, code: 'project_archived', message: 'archived' },
      },
    });
    const show = vi.spyOn(toasts, 'show');
    button(/Reset to the board’s/)!.click();
    await vi.waitFor(() =>
      expect(show).toHaveBeenCalledWith(
        'The Ideas board is archived: your view stays as it was.',
        'failure',
      ),
    );
    expect(el.querySelector('app-ideas-showing')?.textContent).toContain('Your view.');
    expect(words(el.querySelector('app-idea-view-menus button'))).toBe('Group: Stage');
  });

  it('draws the answer when it kept less than was sent, and reads the board again for its fields', async () => {
    const { fixture, el, pick, server } = await page(ideasBoard(), {
      'PUT /ideas/view': SAVED({ group: `field:${F.horizon.id}` }),
    });
    const step = fakeClock(fixture);
    await pick(/^Group/, 'Area', () => step(0));
    await step(400);
    await vi.waitFor(() =>
      expect(server.calls.filter((call) => call.path === '/ideas').length).toBe(2),
    );
    expect(words(el.querySelector('app-idea-view-menus button'))).toBe('Group: Horizon');
  });

  it('never breaks or empties the list on a view naming a field the board no longer shows', async () => {
    const gone = '019aa0c0-0000-7000-8000-000000000999';
    const { heads, el } = await page(
      ideasBoard({
        view: {
          columns: ['health', `field:${gone}`, 'owner'],
          group: `field:${gone}`,
          sort: `field:${gone}`,
          mine: true,
        },
      }),
    );
    expect(heads()[0]).toBe('Now');
    expect(el.querySelectorAll('li[data-key]').length).toBeGreaterThan(0);
    expect(words(el.querySelector('app-idea-view-menus button'))).toBe('Group: Horizon');
  });

  it('makes the view on the page the board’s default and says what that does; nobody’s own view is sent', async () => {
    const mine = ideasBoard({ view: { ...DEFAULT_VIEW, group: 'stage', mine: true } });
    const { button, server, toasts } = await page(mine, {
      'PUT /ideas/view/default': { status: 200, body: { ...DEFAULT_VIEW, group: 'stage' } },
    });
    const show = vi.spyOn(toasts, 'show');
    button(/Make this the board’s default/)!.click();
    await vi.waitFor(() =>
      expect(show).toHaveBeenCalledWith(
        'Everyone who has not changed their own view now opens on this one.',
        'done',
      ),
    );
    expect(server.calls.filter((call) => call.method === 'PUT')).toEqual([
      { method: 'PUT', path: '/ideas/view/default', body: { ...DEFAULT_VIEW, group: 'stage' } },
    ]);
  });

  it('drops the view’s line once the person’s view is the board’s default: no “Your view.”, no Reset, no Make default', async () => {
    const mine = ideasBoard({ view: { ...DEFAULT_VIEW, group: 'stage', mine: true } });
    const { el, button } = await page(mine, {
      'PUT /ideas/view/default': { status: 200, body: { ...DEFAULT_VIEW, group: 'stage' } },
    });
    button(/Make this the board’s default/)!.click();
    await vi.waitFor(() => expect(el.textContent).not.toContain('Your view.'));
    expect(button(/Make this the board’s default/)).toBeUndefined();
    expect(button(/Reset to the board’s/)).toBeUndefined();
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(el.querySelector('app-idea-view-menus button')),
    );
  });

  it('draws no view’s line for an own view equal to the board’s default', async () => {
    const { el } = await page(ideasBoard({ view: { ...DEFAULT_VIEW, mine: true } }));
    expect(el.querySelector('app-ideas-showing')?.textContent).not.toContain('Your view.');
  });

  it('says why the default was refused', async () => {
    const mine = ideasBoard({ view: { ...DEFAULT_VIEW, group: 'stage', mine: true } });
    const { button, toasts } = await page(mine, {
      'PUT /ideas/view/default': {
        status: 409,
        body: { statusCode: 409, code: 'project_archived', message: 'archived' },
      },
    });
    const show = vi.spyOn(toasts, 'show');
    button(/Make this the board’s default/)!.click();
    await vi.waitFor(() =>
      expect(show).toHaveBeenCalledWith(
        'The Ideas board is archived: its default view stays as it was.',
        'failure',
      ),
    );
  });

  it('resets to the board’s view: the own row deleted, the board read again, focus on Group', async () => {
    const mine = ideasBoard({ view: { ...DEFAULT_VIEW, group: 'stage', mine: true } });
    const { el, button, server } = await page(
      [
        { status: 200, body: mine },
        { status: 200, body: ideasBoard() },
      ],
      {
        'DELETE /ideas/view': { status: 200, body: { ...DEFAULT_VIEW, mine: false } },
      },
    );
    button(/Reset to the board’s/)!.click();
    await vi.waitFor(() => expect(el.textContent).not.toContain('Your view.'));
    expect(
      server.calls.some((call) => call.method === 'DELETE' && call.path === '/ideas/view'),
    ).toBe(true);
    expect(words(el.querySelector('app-idea-view-menus button'))).toBe('Group: Horizon');
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(el.querySelector('app-idea-view-menus button')),
    );
  });

  it('sends a change still waiting before Make default, so the default is the view on the page', async () => {
    const mine = ideasBoard({ view: { ...DEFAULT_VIEW, group: 'stage', mine: true } });
    const { fixture, button, pick, puts } = await page(mine, {
      'PUT /ideas/view': SAVED({ group: 'stage', sort: 'title' }),
      'PUT /ideas/view/default': {
        status: 200,
        body: { ...DEFAULT_VIEW, group: 'stage', sort: 'title' },
      },
    });
    const step = fakeClock(fixture);
    await pick(/^Sort/, 'Title', () => step(0));
    button(/Make this the board’s default/)!.click();
    await vi.waitFor(() =>
      expect(puts().map((call) => call.path)).toEqual(['/ideas/view', '/ideas/view/default']),
    );
    expect(puts()[1]!.body).toEqual({ ...DEFAULT_VIEW, group: 'stage', sort: 'title' });
  });

  it('lets a reader keep their own view, with no Make default, no Add a field and no Options', async () => {
    const reader = ideasBoard({
      you: { onBoard: false, admin: false },
      view: { ...DEFAULT_VIEW, group: 'stage', mine: true },
    });
    const { el, button } = await page(reader, {}, READER);
    expect(el.querySelector('app-ideas-showing')?.textContent).toContain('Your view.');
    expect(button(/Reset to the board’s/)).toBeDefined();
    expect(button(/Make this the board’s default/)).toBeUndefined();
    button(/^Columns/)!.click();
    await vi.waitFor(() => expect(document.querySelector('app-columns-panel')).toBeTruthy());
    expect(overlay()?.textContent).not.toContain('Add a field');
    expect(overlay()?.querySelector('button.options')).toBeNull();
  });

  it('opens a Person field’s menu on the first row once added, with the board’s people in it', async () => {
    const sponsor = {
      ...F.goal,
      id: '019aa0c0-0000-7000-8000-000000000781',
      name: 'Sponsor',
      type: 'user' as const,
      role: null,
    };
    const withSponsor = ideasBoard({
      fields: [...Object.values(F), sponsor],
      view: {
        ...DEFAULT_VIEW,
        columns: [...DEFAULT_VIEW.columns, `field:${sponsor.id}`],
        mine: true,
      },
    });
    const { el, button } = await page(
      [
        { status: 200, body: ideasBoard() },
        { status: 200, body: withSponsor },
      ],
      {
        'POST /ideas/fields': { status: 201, body: sponsor },
        'GET /projects/IDEA/people': { status: 200, body: Object.values(IDEA_PEOPLE) },
      },
    );
    button(/^Columns/)!.click();
    await vi.waitFor(() => expect(document.querySelector('app-columns-panel')).toBeTruthy());
    const panel = document.querySelector<HTMLElement>('app-columns-panel')!;
    const press = (name: string) =>
      [...panel.querySelectorAll<HTMLButtonElement>('button')]
        .find((each) => words(each) === name)!
        .click();
    press('Add a field');
    await vi.waitFor(() => expect(panel.querySelector('input[name="name"]')).toBeTruthy());
    const name = panel.querySelector<HTMLInputElement>('input[name="name"]')!;
    name.value = 'Sponsor';
    name.dispatchEvent(new Event('input'));
    panel.querySelector<HTMLButtonElement>('form app-select button')!.click();
    await vi.waitFor(() => expect(document.querySelector('[role="option"]')).toBeTruthy());
    [...document.querySelectorAll<HTMLElement>('[role="option"]')]
      .find((each) => words(each) === 'Person')!
      .click();
    press('Create');
    await vi.waitFor(() => expect(document.querySelector('app-columns-panel')).toBeNull());
    const first = el.querySelector(`li[data-key] [data-slot="${sponsor.id}"] button`)!;
    await vi.waitFor(() => expect(first.getAttribute('aria-expanded')).toBe('true'));
    // Each person as the owner's menu draws them: the face, then the name.
    expect(
      [...document.querySelectorAll('[role="option"]')].some((each) =>
        words(each)?.endsWith('Piotr'),
      ),
    ).toBe(true);
  });

  it('says a taken name from the server’s refusal of a field added from the board, under the name', async () => {
    const { button, server } = await page(ideasBoard(), {
      'POST /ideas/fields': {
        status: 422,
        body: {
          statusCode: 422,
          code: 'validation_failed',
          message: 'Invalid',
          fields: { name: 'taken' },
        },
      },
    });
    button(/^Columns/)!.click();
    await vi.waitFor(() => expect(document.querySelector('app-columns-panel')).toBeTruthy());
    const panel = document.querySelector<HTMLElement>('app-columns-panel')!;
    [...panel.querySelectorAll<HTMLButtonElement>('button')]
      .find((each) => words(each) === 'Add a field')!
      .click();
    await vi.waitFor(() => expect(panel.querySelector('input[name="name"]')).toBeTruthy());
    const name = panel.querySelector<HTMLInputElement>('input[name="name"]')!;
    name.value = 'Region';
    name.dispatchEvent(new Event('input'));
    [...panel.querySelectorAll<HTMLButtonElement>('button')]
      .find((each) => words(each) === 'Create')!
      .click();
    await vi.waitFor(() =>
      expect(panel.textContent).toContain(
        'Another field is called Region. Pick another name, or ask an Admin to show that one here.',
      ),
    );
    expect(
      server.calls.some((call) => call.method === 'POST' && call.path === '/ideas/fields'),
    ).toBe(true);
  });

  it('offers Group, Sort and Columns on the list only, never in Briefing', async () => {
    const { el, fixture } = await page();
    expect(el.querySelector('app-idea-view-menus')).not.toBeNull();
    await TestBed.inject(Router).navigateByUrl('/?tab=brief');
    await fixture.whenStable();
    expect(el.querySelector('app-idea-view-menus')).toBeNull();
  });
});
