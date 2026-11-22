import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Me, ProjectSettings, Status } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { SettingsStore } from './settings.store';
import { StatusesSection } from './statuses-section';
import {
  CLOSED,
  CODE_REVIEW,
  DONE,
  FLEET_SETTINGS,
  IN_PROGRESS,
  IN_QA,
  READY_FOR_QA,
  REOPENED,
  TO_DO,
  answered,
  refused,
  settingsAs,
} from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
const ALL = [TO_DO, REOPENED, IN_PROGRESS, CODE_REVIEW, READY_FOR_QA, IN_QA, DONE, CLOSED];
const withStatuses = (statuses: Status[], inUse = FLEET_SETTINGS.inUse) =>
  answered(FLEET_SETTINGS, { statuses }, { inUse });

async function render(routes: Record<string, Reply | readonly Reply[]>, options: { me?: Me } = {}) {
  const server = fakeServer(routes);
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      SettingsStore,
      { provide: SessionClient, useValue: { me: () => Promise.resolve(options.me ?? ANNA) } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const store = TestBed.inject(SettingsStore);
  await store.load('FLT');
  const toast = vi.spyOn(TestBed.inject(ToastService), 'show');
  const fixture = TestBed.createComponent(StatusesSection);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    await tick();
    await fixture.whenStable();
  };
  /** Each category's heading and the names in its list. */
  const groups = () =>
    [...el.querySelectorAll('app-reorder-list')].map((list) => [
      list.querySelector('ul')?.getAttribute('aria-label'),
      [...list.querySelectorAll('ul > li')].map((row) => text(row.querySelector('.name'))),
    ]);
  const button = (name: string, scope: ParentNode = el) =>
    [...scope.querySelectorAll<HTMLButtonElement>('button')].find(
      (node) => (node.getAttribute('aria-label') ?? text(node)) === name,
    );
  const menu = async (status: string) => {
    button(`More for ${status}`)?.click();
    await settle();
    return [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
  };
  const item = async (status: string, name: string) =>
    (await menu(status)).find((node) => text(node)?.startsWith(name));
  const field = (name: string) => el.querySelector<HTMLInputElement>(`input[name="${name}"]`);
  const type = async (name: string, value: string) => {
    const input = field(name);
    if (!input) throw new Error(`no field ${name}`);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  };
  const sent = (method: string) => server.calls.filter((call) => call.method === method);
  const escape = () =>
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }),
    );
  return {
    fixture,
    el,
    server,
    store,
    toast,
    settle,
    groups,
    button,
    menu,
    item,
    field,
    type,
    sent,
    escape,
  };
}

const loaded = (settings: ProjectSettings = FLEET_SETTINGS) => ({
  'GET /projects/FLT/settings': ok(settings),
});
const dialog = () => document.querySelector('[role="dialog"]');
const dialogButton = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
    (node) => text(node) === name,
  );
const radio = (name: string, scope: ParentNode = document) =>
  [...scope.querySelectorAll<HTMLInputElement>('input[type="radio"]')].find(
    (node) => text(node.labels?.[0]) === name,
  );
const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')];
const optionName = (node: HTMLElement) => text(node.querySelector('[class~="tw:sr-only"]') ?? node);

describe('StatusesSection', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.replaceChildren());
  });

  it('groups the statuses under To do, In progress and Done in their order, one list each', async () => {
    const { el, groups } = await render(loaded());
    expect(text(el.querySelector('h2'))).toBe('Statuses');
    expect(groups()).toEqual([
      ['To do', ['To do', 'Reopened']],
      ['In progress', ['In progress', 'Code review', 'Ready for QA', 'In QA']],
      ['Done', ['Done', 'Closed']],
    ]);
    expect([...el.querySelectorAll('h3')].map(text)).toEqual(
      expect.arrayContaining(['To do', 'In progress', 'Done']),
    );
  });

  it('says "New issues start in To do." after the first to-do status by position', async () => {
    const { el } = await render(loaded(withStatuses([REOPENED, TO_DO, ...ALL.slice(2)])));
    expect(text(el.querySelector('.lead'))).toBe(
      'Issues move through these, in this order on the board. New issues start in Reopened.',
    );
  });

  it('adds a status with name, category and colour; a category change swaps the colours and takes its first', async () => {
    const blocked: Status = {
      ...CODE_REVIEW,
      id: CODE_REVIEW.id.replace('404', '409'),
      name: 'Blocked',
    };
    const { button, type, settle, sent, toast, field, el } = await render({
      ...loaded(),
      'POST /projects/FLT/statuses': ok(withStatuses([...ALL, blocked])),
    });
    await type('status-name', 'Blocked');
    const colours = () =>
      [...el.querySelectorAll<HTMLInputElement>('form.add input[type="radio"]')].map((node) =>
        text(node.labels?.[0]),
      );
    expect(colours()).toEqual(['Amber', 'Blue', 'Pink', 'Teal']);
    expect(radio('Amber')?.checked).toBe(true);
    // Category: To do, then back to In progress.
    el.querySelector<HTMLButtonElement>('form.add button[aria-haspopup="listbox"]')?.click();
    await settle();
    expect(options().map(optionName)).toEqual(['To do', 'In progress', 'Done']);
    options()[0]?.click();
    await settle();
    expect(colours()).toEqual(['Grey dashed ring', 'Red ring']);
    expect(radio('Grey dashed ring')?.checked).toBe(true);
    el.querySelector<HTMLButtonElement>('form.add button[aria-haspopup="listbox"]')?.click();
    await settle();
    options()[1]?.click();
    await settle();
    radio('Blue')?.click();
    await settle();
    button('Add')?.click();
    await settle();
    expect(sent('POST').map((call) => call.body)).toEqual([
      { name: 'Blocked', category: 'in_progress', color: 'st-review', version: 7 },
    ]);
    expect(toast).toHaveBeenCalledWith('Blocked added.', 'done');
    expect(field('status-name')?.value).toBe('');
  });

  it('says "A project has at most 100 statuses." under the name when the project is full', async () => {
    const { button, type, settle, field, el } = await render({
      ...loaded(),
      'GET /projects/FLT/settings': [ok(FLEET_SETTINGS), ok(FLEET_SETTINGS)],
      'POST /projects/FLT/statuses': refused(409, 'too_many'),
    });
    await type('status-name', 'Blocked');
    button('Add')?.click();
    await settle();
    expect(el.textContent).toContain('A project has at most 100 statuses.');
    expect(document.activeElement).toBe(field('status-name'));
  });

  it('changes a colour through the swatch group, then gives focus back to the colour button', async () => {
    const { button, settle, sent } = await render({
      ...loaded(),
      [`PATCH /projects/FLT/statuses/${IN_QA.id}`]: ok(
        withStatuses(ALL.map((each) => (each === IN_QA ? { ...IN_QA, color: 'st-review' } : each))),
      ),
    });
    const colour = button('Colour of In QA: Teal');
    expect(colour?.getAttribute('aria-haspopup')).toBe('dialog');
    colour?.click();
    await settle();
    expect(colour?.getAttribute('aria-expanded')).toBe('true');
    const panel = document.querySelector('[role="dialog"]');
    expect(text(panel?.querySelector('legend'))).toBe('Colour of In QA');
    expect(document.activeElement).toBe(radio('Teal', panel ?? document));
    radio('Blue', panel ?? document)?.click();
    await settle();
    expect(sent('PATCH').map((call) => call.body)).toEqual([{ color: 'st-review', version: 7 }]);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(button('Colour of In QA: Blue'));
  });

  it('closes the colour choice with Escape, sending nothing, and gives focus back', async () => {
    const { button, settle, sent, escape } = await render(loaded());
    button('Colour of Done: Green check')?.click();
    await settle();
    escape();
    await settle();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(sent('PATCH')).toEqual([]);
    expect(document.activeElement).toBe(button('Colour of Done: Green check'));
  });

  it('offers only the colours of the status’s category', async () => {
    const { button, settle } = await render(loaded());
    button('Colour of Reopened: Red ring')?.click();
    await settle();
    expect(
      [...document.querySelectorAll<HTMLInputElement>('[role="dialog"] input[type="radio"]')].map(
        (node) => text(node.labels?.[0]),
      ),
    ).toEqual(['Grey dashed ring', 'Red ring']);
  });

  it('changes the category from the row’s menu, and holds it with its reason while issues use the status', async () => {
    const used = { statuses: [TO_DO.id, IN_QA.id], types: [] };
    const { item, menu, settle, sent, escape } = await render({
      ...loaded(withStatuses(ALL, used)),
      [`PATCH /projects/FLT/statuses/${DONE.id}`]: ok(
        withStatuses(
          ALL.map((each) =>
            each === DONE ? { ...DONE, category: 'in_progress', color: 'st-progress' } : each,
          ),
          used,
        ),
      ),
    });
    const held = await item('In QA', 'Make In QA a to-do status');
    expect(held?.getAttribute('aria-disabled')).toBe('true');
    expect(text(held)).toContain(
      'Issues use In QA, so its category cannot change. To change it, add a status in the category you want and remove In QA, moving its issues there.',
    );
    escape();
    await settle();
    const items = (await menu('Done')).map(text);
    expect(items).toEqual([
      'Rename',
      'Make Done a to-do status',
      'Make Done an in-progress status',
      'Remove Done…',
    ]);
    escape();
    await settle();
    (await item('Done', 'Make Done an in-progress status'))?.click();
    await settle();
    // No colour: the server takes the new category's first when the old one does not fit (decision 14).
    expect(sent('PATCH').map((call) => [call.path, call.body])).toEqual([
      // Version 8: the settings shown are an answer (`withStatuses`).
      [`/projects/FLT/statuses/${DONE.id}`, { category: 'in_progress', version: 8 }],
    ]);
  });

  it('reads again and holds the category when an issue arrived meanwhile', async () => {
    const used = { statuses: [TO_DO.id, CODE_REVIEW.id], types: [] };
    const { item, settle, toast } = await render({
      'GET /projects/FLT/settings': [ok(FLEET_SETTINGS), ok(withStatuses(ALL, used))],
      [`PATCH /projects/FLT/statuses/${CODE_REVIEW.id}`]: refused(409, 'status_in_use'),
    });
    (await item('Code review', 'Make Code review a to-do status'))?.click();
    await settle();
    expect(toast).toHaveBeenCalledWith('Issues use this status, so its category cannot change.');
    const held = await item('Code review', 'Make Code review a to-do status');
    expect(held?.getAttribute('aria-disabled')).toBe('true');
  });

  it('removes a status with issues after choosing where they go and, for Closed, which resolution', async () => {
    const used = { statuses: [TO_DO.id, IN_QA.id], types: [] };
    const { item, settle, sent, toast, groups } = await render({
      ...loaded(withStatuses(ALL, used)),
      [`POST /projects/FLT/statuses/${IN_QA.id}/retire`]: ok(
        withStatuses(
          ALL.filter((each) => each !== IN_QA),
          { statuses: [TO_DO.id, CLOSED.id], types: [] },
        ),
      ),
    });
    (await item('In QA', 'Remove In QA'))?.click();
    await settle();
    expect(text(dialog())).toContain('Issues use In QA. Choose the status they move to.');
    dialog()?.querySelector<HTMLButtonElement>('button[aria-haspopup]')?.click();
    await settle();
    // Every other active status, of any category.
    expect(options().map(optionName)).toEqual([
      'To do',
      'Reopened',
      'In progress',
      'Code review',
      'Ready for QA',
      'Done',
      'Closed',
    ]);
    options()[6]?.click();
    await settle();
    expect(dialogButton('Remove In QA')?.getAttribute('aria-disabled')).toBe('true');
    dialog()?.querySelectorAll<HTMLButtonElement>('button[aria-haspopup]')[1]?.click();
    await settle();
    expect(options().map(optionName)).toEqual(['Duplicate', "Won't do", 'No repro']);
    options()[1]?.click();
    await settle();
    dialogButton('Remove In QA')?.click();
    await settle();
    expect(sent('POST').map((call) => call.body)).toEqual([
      { moveTo: CLOSED.id, resolution: "Won't do", version: 8 },
    ]);
    expect(toast).toHaveBeenCalledWith('In QA removed.', 'done');
    expect(groups()[1]?.[1]).toEqual(['In progress', 'Code review', 'Ready for QA']);
  });

  it('holds Remove and both category items of the last status of a category with its reason', async () => {
    const simple = [TO_DO, IN_PROGRESS, DONE];
    const { item, menu, settle, escape } = await render(loaded(withStatuses(simple)));
    const items = await menu('In progress');
    for (const name of [
      'Make In progress a to-do status',
      'Make In progress a done status',
      'Remove In progress…',
    ]) {
      const each = items.find((node) => text(node)?.startsWith(name));
      expect(each?.getAttribute('aria-disabled')).toBe('true');
      expect(text(each)).toContain('A project keeps at least one status in each category.');
    }
    escape();
    await settle();
    expect((await item('In progress', 'Rename'))?.getAttribute('aria-disabled')).not.toBe('true');
  });

  it('moves a status inside its category and sends the whole order', async () => {
    const { button, settle, sent, groups } = await render({
      ...loaded(),
      'PUT /projects/FLT/statuses/order': ok(
        withStatuses([
          TO_DO,
          REOPENED,
          IN_PROGRESS,
          READY_FOR_QA,
          CODE_REVIEW,
          IN_QA,
          DONE,
          CLOSED,
        ]),
      ),
    });
    button('Move Ready for QA up')?.click();
    await settle();
    expect(sent('PUT').map((call) => call.body)).toEqual([
      {
        ids: [TO_DO, REOPENED, IN_PROGRESS, READY_FOR_QA, CODE_REVIEW, IN_QA, DONE, CLOSED].map(
          (each) => each.id,
        ),
        version: 7,
      },
    ]);
    expect(groups()[1]?.[1]).toEqual(['In progress', 'Ready for QA', 'Code review', 'In QA']);
  });

  it('renames in the row, says "A status named In QA exists." for a taken name, and returns focus to the row’s More', async () => {
    const { item, field, type, button, settle, sent, el } = await render({
      ...loaded(),
      [`PATCH /projects/FLT/statuses/${READY_FOR_QA.id}`]: [
        refused(422, 'validation_failed', { fields: { name: 'taken' } }),
        ok(
          withStatuses(
            ALL.map((each) => (each === READY_FOR_QA ? { ...each, name: 'Ready' } : each)),
          ),
        ),
      ],
    });
    (await item('Ready for QA', 'Rename'))?.click();
    await settle();
    expect(document.activeElement).toBe(field('rename'));
    await type('rename', 'in qa');
    button('Save')?.click();
    await settle();
    expect(el.textContent).toContain('A status named In QA exists.');
    expect(field('rename')?.value).toBe('in qa');
    expect(document.activeElement).toBe(field('rename'));
    await type('rename', 'Ready');
    button('Save')?.click();
    await settle();
    expect(sent('PATCH').map((call) => call.body)).toEqual([
      { name: 'in qa', version: 7 },
      { name: 'Ready', version: 7 },
    ]);
    expect(document.activeElement).toBe(button('More for Ready'));
  });

  it('edits Closed’s resolutions in the row and sends the whole list; Done offers to add some', async () => {
    const { el, button, settle, sent } = await render({
      ...loaded(),
      [`PATCH /projects/FLT/statuses/${CLOSED.id}`]: ok(
        withStatuses(
          ALL.map((each) => (each === CLOSED ? { ...CLOSED, resolutions: ['Duplicate'] } : each)),
        ),
      ),
    });
    const done = el.querySelectorAll('app-reorder-list')[2]?.querySelectorAll('ul > li')[0];
    expect(text(done)).toContain('No resolutions.');
    expect(button('Add resolutions', done ?? el)).toBeDefined();
    const closed = el.querySelectorAll('app-reorder-list')[2]?.querySelectorAll('ul > li')[1];
    expect([...(closed?.querySelectorAll('app-chip') ?? [])].map(text)).toEqual([
      'Duplicate',
      "Won't do",
      'No repro',
    ]);
    button('Edit resolutions')?.click();
    await settle();
    const editor = el.querySelector('app-resolutions-editor');
    expect(editor).not.toBeNull();
    button("Remove Won't do", editor ?? el)?.click();
    await settle();
    button('Remove No repro', editor ?? el)?.click();
    await settle();
    button('Save', editor ?? el)?.click();
    await settle();
    expect(sent('PATCH').map((call) => call.body)).toEqual([
      { resolutions: ['Duplicate'], version: 7 },
    ]);
    expect(el.querySelector('app-resolutions-editor')).toBeNull();
    expect(document.activeElement).toBe(button('Edit resolutions'));
  });

  it('says "Each resolution once." when the server finds two', async () => {
    const { el, button, settle } = await render({
      ...loaded(),
      [`PATCH /projects/FLT/statuses/${CLOSED.id}`]: refused(422, 'validation_failed', {
        fields: { resolutions: 'taken' },
      }),
    });
    button('Edit resolutions')?.click();
    await settle();
    button('Save', el.querySelector('app-resolutions-editor') ?? el)?.click();
    await settle();
    expect(el.querySelector('app-resolutions-editor')?.textContent).toContain(
      'Each resolution once.',
    );
  });

  it('is read-only for a Member: glyph, name, the colour in words and the resolutions as chips', async () => {
    const { el, groups } = await render(loaded(settingsAs('Member')), { me: PIOTR });
    expect(groups().flatMap(([, names]) => names)).toHaveLength(8);
    expect(el.querySelectorAll('button, input').length).toBe(0);
    const rows = [...el.querySelectorAll('ul > li')].map(text);
    expect(rows[0]).toBe('To do Grey dashed ring');
    expect(rows[7]).toBe("Closed Grey cross Duplicate Won't do No repro");
  });

  it('keeps the row busy while its command runs, and every other control held', async () => {
    let release: () => void = () => undefined;
    const server = fakeServer({
      ...loaded(),
      [`PATCH /projects/FLT/statuses/${CODE_REVIEW.id}`]: ok(
        withStatuses(
          ALL.map((each) => (each === CODE_REVIEW ? { ...each, color: 'st-inqa' } : each)),
        ),
      ),
    });
    const { fixture, el, button, settle } = await render(loaded());
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      await new Promise<void>((resolve) => (release = resolve));
      return server.fetch(input, init);
    });
    button('Colour of Code review: Blue')?.click();
    await settle();
    radio('Teal', dialog() ?? document)?.click();
    await tick();
    fixture.detectChanges();
    const row = el.querySelectorAll('app-reorder-list')[1]?.querySelectorAll('ul > li')[1];
    expect(row?.querySelector('.wl-spinner')).not.toBeNull();
    expect(button('Colour of Code review: Blue')?.getAttribute('aria-disabled')).toBe('true');
    expect(button('More for Code review')?.getAttribute('aria-disabled')).toBe('true');
    expect(button('Move In QA up')?.getAttribute('aria-disabled')).toBe('true');
    expect(button('Add')?.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(button('Colour of Code review: Blue'));
    release();
    await settle();
    expect(el.querySelector('.wl-spinner')).toBeNull();
  });

  it('keeps the edited resolutions after a version conflict, to check and save again', async () => {
    const theirs = withStatuses(
      ALL.map((each) => (each === CODE_REVIEW ? { ...each, name: 'Review' } : each)),
    );
    const { el, button, settle, toast } = await render({
      'GET /projects/FLT/settings': [ok(FLEET_SETTINGS), ok(theirs)],
      [`PATCH /projects/FLT/statuses/${CLOSED.id}`]: refused(409, 'version_conflict', {
        version: 8,
      }),
    });
    button('Edit resolutions')?.click();
    await settle();
    const editor = () => el.querySelector('app-resolutions-editor');
    button("Remove Won't do", editor() ?? el)?.click();
    await settle();
    button('Save', editor() ?? el)?.click();
    await settle();
    expect(toast).toHaveBeenCalled();
    expect(editor()).not.toBeNull();
    expect(
      [...(editor()?.querySelectorAll<HTMLInputElement>('input[name="resolution"]') ?? [])].map(
        (input) => input.value,
      ),
    ).toEqual(['Duplicate', 'No repro']);
    // The reload shows: the other change is in the list.
    expect(text(el)).toContain('Review');
  });

  it('closes the resolutions editor when the status is gone', async () => {
    const { el, button, settle } = await render({
      'GET /projects/FLT/settings': [ok(FLEET_SETTINGS), ok(FLEET_SETTINGS)],
      [`PATCH /projects/FLT/statuses/${CLOSED.id}`]: refused(404, 'status_not_found'),
    });
    button('Edit resolutions')?.click();
    await settle();
    button('Save', el.querySelector('app-resolutions-editor') ?? el)?.click();
    await settle();
    expect(el.querySelector('app-resolutions-editor')).toBeNull();
  });

  it('puts focus in the resolutions editor when it opens', async () => {
    const { el, button, settle } = await render(loaded());
    button('Edit resolutions')?.click();
    await settle();
    expect(document.activeElement).toBe(
      el.querySelector('app-resolutions-editor input[name="resolution"]'),
    );
    button('Add resolutions')?.click();
    await settle();
    expect(document.activeElement).toBe(
      el.querySelector('app-resolutions-editor input[name="new-resolution"]'),
    );
  });

  it('draws each resolution as a label chip that ends in an ellipsis, its whole word in its title', async () => {
    const long = 'Won’t fix: the customer withdrew the whole request';
    const { el } = await render(
      loaded(
        withStatuses(
          ALL.map((each) => (each === CLOSED ? { ...each, resolutions: [long] } : each)),
        ),
      ),
    );
    const chip = el.querySelector('app-chip');
    expect(long).toHaveLength(50);
    expect(chip?.getAttribute('data-tone')).toBe('label');
    expect(chip?.getAttribute('title')).toBe(long);
    expect(text(chip)).toBe(long);
  });

  it('keeps a held row’s More bound to its menu, so no stale aria-controls is left, and opens nothing', async () => {
    let release: () => void = () => undefined;
    const server = fakeServer({
      ...loaded(),
      [`PATCH /projects/FLT/statuses/${CODE_REVIEW.id}`]: ok(withStatuses(ALL)),
    });
    const { fixture, button, settle, escape } = await render(loaded());
    // Open and close one menu first: CDK then names it in aria-controls.
    button('More for In QA')?.click();
    await settle();
    escape();
    await settle();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      await new Promise<void>((resolve) => (release = resolve));
      return server.fetch(input, init);
    });
    button('Colour of Code review: Blue')?.click();
    await settle();
    radio('Teal', dialog() ?? document)?.click();
    await tick();
    fixture.detectChanges();
    const more = button('More for In QA');
    expect(more?.getAttribute('aria-disabled')).toBe('true');
    expect(more?.getAttribute('aria-expanded')).toBe('false');
    more?.click();
    more?.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'ArrowDown',
        keyCode: 40,
        bubbles: true,
        cancelable: true,
      }),
    );
    fixture.detectChanges();
    expect(document.querySelector('[role="menu"]')).toBeNull();
    release();
    await settle();
  });
});
