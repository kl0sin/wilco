import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  STATUS_COLOURS,
  type BoardField,
  type ColumnId,
  type CreateBoardField,
  type IdeasBoard,
} from '@wilco/contracts';
import { ColumnsPanel, type FieldResult, type OptionsBody } from './columns-panel';
import { fakeClock } from '../ui/atoms/testing';
import { DEFAULT_VIEW, IDEA_FIELDS, ideasBoard } from './testing';

const F = IDEA_FIELDS;
const REGION: BoardField = {
  ...F.area,
  id: '019aa0c0-0000-7000-8000-000000000799',
  name: 'Region',
  role: null,
  options: [
    {
      id: '019aa0c0-0000-7000-8000-000000000798',
      label: 'North',
      color: 'st-todo',
      retired: false,
    },
  ],
};

@Component({
  imports: [ColumnsPanel],
  template: `
    <app-columns-panel
      [board]="board()"
      [add]="add"
      [saveOptions]="saveOptions"
      (columns)="moved($event)"
      (added)="added.push($event)"
    />
  `,
})
class Host {
  readonly board = signal<IdeasBoard>(ideasBoard());
  readonly sent: ColumnId[][] = [];
  readonly added: BoardField[] = [];
  readonly adds: CreateBoardField[] = [];
  readonly saves: { field: BoardField; body: OptionsBody }[] = [];
  addResult: FieldResult = { ok: true, field: REGION };
  saveResult: FieldResult = { ok: true, field: F.horizon };
  readonly add = (body: CreateBoardField) => {
    this.adds.push(body);
    return Promise.resolve(this.addResult);
  };
  readonly saveOptions = (field: BoardField, body: OptionsBody) => {
    this.saves.push({ field, body });
    return Promise.resolve(this.saveResult);
  };
  /** As the store does: the view on the page changes at once. */
  moved(columns: ColumnId[]): void {
    this.sent.push(columns);
    this.board.update((board) => ({ ...board, view: { ...board.view, columns } }));
  }
}

const words = (each: Element | null | undefined) => each?.textContent?.replace(/\s+/g, ' ').trim();

async function render(board = ideasBoard()) {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.board.set(board);
  const el = fixture.nativeElement as HTMLElement;
  document.body.append(el);
  await fixture.whenStable();
  const settle = () => fixture.whenStable();
  const cols = () => [...el.querySelectorAll<HTMLElement>('[data-col]')];
  const names = () => cols().map((col) => words(col.querySelector('label')));
  const col = (name: string) => cols().find((each) => words(each.querySelector('label')) === name)!;
  const box = (name: string) =>
    col(name).querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  const row = (name: string) => col(name).closest('li')!;
  const button = (name: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (each) => words(each) === name || each.getAttribute('aria-label') === name,
    );
  return { fixture, el, settle, names, box, row, button, host: fixture.componentInstance };
}

describe('ColumnsPanel', () => {
  afterEach(() =>
    document.querySelectorAll('app-columns-panel').forEach((each) => each.parentElement?.remove()),
  );

  it('cuts a long field name at two lines with an ellipsis and keeps the whole name in its title', async () => {
    const long = 'Customer segments that asked for it in the last two tenders and the one after';
    const board = ideasBoard();
    const { box } = await render({
      ...board,
      fields: board.fields.map((f) => (f.id === F.segments.id ? { ...f, name: long } : f)),
    });
    const name = box(long).parentElement!.querySelector<HTMLElement>('.name')!;
    expect(name.title).toBe(long);
    const style = getComputedStyle(name);
    // The test DOM computes no line clamp: the rule that draws the name says it.
    const rules = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]);
    expect(
      rules.some(
        (rule) =>
          rule instanceof CSSStyleRule &&
          name.matches(rule.selectorText) &&
          /line-clamp:\s*2/.test(rule.cssText),
      ),
    ).toBe(true);
    expect(style.overflow).toBe('hidden');
  });

  it('lists the title first and fixed, then the shown columns in the view’s order in the app’s reorder list, then the rest unticked', async () => {
    const { el, names, box } = await render();
    const fixed = el.querySelector('.fixed');
    expect(words(fixed)).toContain('Idea, the title and pitch');
    expect(words(fixed)).toContain('always first');
    expect(fixed?.querySelector<HTMLInputElement>('input')?.disabled).toBe(true);
    expect(el.querySelector('app-reorder-list')).not.toBeNull();
    expect(names().slice(0, 7)).toEqual([
      'Health',
      'Latest update',
      'Delivery',
      'Impact',
      'Effort',
      'Horizon',
      'Owner',
    ]);
    expect(
      names()
        .slice(0, 7)
        .every((name) => box(name!).checked),
    ).toBe(true);
    expect(names().slice(7)).toEqual([
      'Stage',
      'Raised by',
      'Last comment',
      'Updated',
      'Category',
      'Confidence',
      'Area',
      'Customer segments',
      'Customers',
      'Goal',
      'Start',
      'Target',
    ]);
    expect(
      names()
        .slice(7)
        .some((name) => box(name!).checked),
    ).toBe(false);
  });

  it('explains the fixed and the shared in words: Health’s names fixed, the grouping shown as the groups, Options on the board’s list fields only', async () => {
    const shared = { ...F.area, shared: true };
    const board = ideasBoard({
      fields: Object.values(F).map((field) => (field.id === F.area.id ? shared : field)),
    });
    const { row } = await render(board);
    expect(words(row('Health'))).toContain('names fixed');
    expect(row('Horizon').querySelector('.grouped.beside')?.textContent?.trim()).toBe('the group');
    expect(row('Horizon').querySelector('.grouped.under')?.textContent?.trim()).toBe(
      'Shown as the groups',
    );
    expect(row('Horizon').querySelector('button.options')).not.toBeNull();
    expect(row('Impact').querySelector('button.options')).not.toBeNull();
    expect(row('Customer segments').querySelector('button.options')).not.toBeNull();
    expect(row('Goal').querySelector('button.options')).toBeNull();
    expect(row('Owner').querySelector('button.options')).toBeNull();
    expect(row('Area').querySelector('button.options')).toBeNull();
    expect(words(row('Area'))).toContain(
      'Shared with another project: an Admin changes its options.',
    );
  });

  it('names the projects a shared field is set up in when the answer gives them', async () => {
    const board = ideasBoard({
      fields: Object.values(F).map((field) =>
        field.id === F.area.id
          ? { ...field, shared: true, sharedWith: ['Depot floor', 'Dispatch'] }
          : field.id === F.category.id
            ? { ...field, shared: true, sharedWith: ['Dispatch'] }
            : field,
      ),
    });
    const { row } = await render(board);
    expect(words(row('Area'))).toContain(
      'Shared with Depot floor and Dispatch: an Admin changes its options.',
    );
    expect(words(row('Category'))).toContain('Shared with Dispatch: an Admin changes its options.');
  });

  it('gives a reader no Options and no Add a field, and keeps their own columns', async () => {
    const { el, row, box, host, settle } = await render(
      ideasBoard({ you: { onBoard: false, admin: false } }),
    );
    expect(el.querySelector('button.options')).toBeNull();
    expect(row('Horizon').textContent).not.toContain('Options');
    expect(el.textContent).not.toContain('Add a field');
    box('Impact').click();
    await settle();
    expect(host.sent.at(-1)).not.toContain(`field:${F.impact.id}`);
  });

  it('hides a column when unticked and shows one at the end when ticked; nothing else changes', async () => {
    const { box, host, settle } = await render();
    box('Impact').click();
    await settle();
    expect(host.sent.at(-1)).toEqual(
      DEFAULT_VIEW.columns.filter((c) => c !== `field:${F.impact.id}`),
    );
    box('Area').click();
    await settle();
    expect(host.sent.at(-1)).toEqual([
      ...DEFAULT_VIEW.columns.filter((c) => c !== `field:${F.impact.id}`),
      `field:${F.area.id}`,
    ]);
  });

  it('keeps focus on a column’s checkbox when it is unticked and moves to the hidden list, past the shown row’s leave', async () => {
    const { el, box, fixture } = await render();
    const step = fakeClock(fixture);
    // In a browser the reorder list keeps the leaving row, faded with wl-fade-out, while the hidden list already holds the column; jsdom runs no leave, so the spec keeps a copy of the row as the browser does.
    const shownRow = box('Latest update').closest('li')!;
    const leaving = shownRow.cloneNode(true) as HTMLElement;
    leaving.classList.add('wl-fade-out');
    box('Latest update').focus();
    box('Latest update').click();
    shownRow.after(leaving);
    await step(0);
    await step(200);
    leaving.remove();
    const hidden = el.querySelector<HTMLInputElement>(
      'ul.list li[data-col="update"] input[type="checkbox"]',
    );
    expect(hidden).not.toBeNull();
    expect(document.activeElement).toBe(hidden);
  });

  it('moves a shown column with Alt+↑ and Alt+↓ on its checkbox, focus kept on it, and says where it went', async () => {
    const { box, host, settle, names } = await render();
    box('Owner').focus();
    box('Owner').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true }),
    );
    await settle();
    expect(host.sent.at(-1)).toEqual([
      'health',
      'update',
      'delivery',
      `field:${F.impact.id}`,
      `field:${F.effort.id}`,
      'owner',
      `field:${F.horizon.id}`,
    ]);
    expect(names().slice(5, 7)).toEqual(['Owner', 'Horizon']);
    await vi.waitFor(() => expect(document.activeElement).toBe(box('Owner')));
    box('Health').focus();
    box('Health').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true }),
    );
    await settle();
    expect(host.sent.length).toBe(1);
  });

  it('moves a shown column by its Move buttons too, the reorder list’s keyboard and touch path', async () => {
    const { row, host, settle } = await render();
    row('Health').querySelector<HTMLButtonElement>('[data-move="down"]')!.click();
    await settle();
    expect(host.sent.at(-1)?.slice(0, 2)).toEqual(['update', 'health']);
  });

  it('settles a move by its Move button and says where the column went, the reorder list’s busy handshake run', async () => {
    const { row, fixture } = await render();
    const step = fakeClock(fixture);
    row('Health').querySelector<HTMLButtonElement>('[data-move="down"]')!.click();
    await step(0);
    await step(200);
    expect(document.getElementById('wl-announcer')?.textContent).toBe(
      'Health moved to position 2.',
    );
  });

  it('adds a field: a name, one of six kinds, options one per line; Create sends it and the field is said back', async () => {
    const { el, button, host, settle } = await render();
    button('Add a field')!.click();
    await settle();
    const name = el.querySelector<HTMLInputElement>('input[name="name"]')!;
    expect(document.activeElement).toBe(name);
    name.value = 'Region';
    name.dispatchEvent(new Event('input'));
    el.querySelector<HTMLButtonElement>('app-select button')!.click();
    await settle();
    const kinds = [...document.querySelectorAll<HTMLElement>('[role="option"]')];
    expect(kinds.map(words)).toEqual([
      'Text',
      'Number',
      'One of a list',
      'Several of a list',
      'Person',
      'Date',
    ]);
    kinds[2]!.click();
    await settle();
    const options = el.querySelector<HTMLTextAreaElement>('textarea[name="options"]')!;
    options.value = 'North\n\n  South \nNorth';
    options.dispatchEvent(new Event('input'));
    button('Create')!.click();
    await settle();
    await vi.waitFor(() =>
      expect(host.adds).toEqual([
        {
          name: 'Region',
          type: 'select',
          options: [
            { label: 'North', color: STATUS_COLOURS[0] },
            { label: 'South', color: STATUS_COLOURS[1] },
          ],
        },
      ]),
    );
    expect(host.added).toEqual([REGION]);
  });

  it('says a taken name in the board’s words, keeps what was typed and the focus on the name', async () => {
    const { el, button, host, settle } = await render();
    host.addResult = { ok: false, say: null, errors: { name: 'taken' } };
    button('Add a field')!.click();
    await settle();
    const name = el.querySelector<HTMLInputElement>('input[name="name"]')!;
    name.value = 'Region';
    name.dispatchEvent(new Event('input'));
    button('Create')!.click();
    await vi.waitFor(() =>
      expect(el.textContent).toContain(
        'Another field is called Region. Pick another name, or ask an Admin to show that one here.',
      ),
    );
    expect(name.value).toBe('Region');
    expect(document.activeElement).toBe(name);
    expect(host.added).toEqual([]);
  });

  it('asks for a name before sending, and Cancel goes back to the columns with focus on Add a field', async () => {
    const { el, button, host, settle } = await render();
    button('Add a field')!.click();
    await settle();
    button('Create')!.click();
    await settle();
    expect(el.textContent).toContain('Enter a name.');
    expect(host.adds).toEqual([]);
    button('Cancel')!.click();
    await settle();
    await vi.waitFor(() => expect(document.activeElement).toBe(button('Add a field')));
  });

  it('opens Options in the settings’ field form, lazily, and saves its options with the field’s version', async () => {
    const { el, row, host, settle, button } = await render();
    row('Horizon').querySelector<HTMLButtonElement>('button.options')!.click();
    await vi.waitFor(() => expect(el.querySelector('app-field-form')).not.toBeNull());
    await settle();
    const label = el.querySelector<HTMLInputElement>('app-field-form input[name="option"]')!;
    expect(label.value).toBe('Now');
    // The form embedded in the panel: plain rows, the field named in the panel's head.
    expect(el.querySelector('app-field-form form')?.classList.contains('embedded')).toBe(true);
    expect(words(el.querySelector('.head .title'))).toBe('Horizon');
    el.querySelector<HTMLFormElement>('app-field-form form')!.requestSubmit();
    await vi.waitFor(() => expect(host.saves.length).toBe(1));
    expect(host.saves[0]!.field.id).toBe(F.horizon.id);
    expect(host.saves[0]!.body.version).toBe(F.horizon.version);
    expect(host.saves[0]!.body.options?.map((option) => option.label)).toEqual([
      'Now',
      'Next',
      'Later',
    ]);
    await vi.waitFor(() => expect(el.querySelector('app-field-form')).toBeNull());
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(row('Horizon').querySelector('button.options')),
    );
    expect(button('Add a field')).toBeDefined();
  });

  it('keeps the form and says why when the options were not saved', async () => {
    const { el, row, host } = await render();
    host.saveResult = {
      ok: false,
      say: 'Shared with another project now: an Admin changes its options.',
      errors: {},
    };
    row('Horizon').querySelector<HTMLButtonElement>('button.options')!.click();
    await vi.waitFor(() => expect(el.querySelector('app-field-form form')).not.toBeNull());
    el.querySelector<HTMLFormElement>('app-field-form form')!.requestSubmit();
    await vi.waitFor(() =>
      expect(el.textContent).toContain(
        'Shared with another project now: an Admin changes its options.',
      ),
    );
    expect(el.querySelector('app-field-form')).not.toBeNull();
  });
});
