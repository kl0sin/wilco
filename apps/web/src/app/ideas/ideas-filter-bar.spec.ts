import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { IdeaFilters, IdeasBoard, PersonRef } from '@wilco/contracts';
import { fakeClock } from '../ui/atoms/testing';
import { IdeasFilterBar, type IdeaFilterChange } from './ideas-filter-bar';
import { IDEA_FIELDS, IDEA_PEOPLE, ideasBoard } from './testing';

const F = IDEA_FIELDS;
const optionId = (field: (typeof F)[keyof typeof F], label: string) =>
  field.options.find((each) => each.label === label)!.id;

@Component({
  imports: [IdeasFilterBar],
  template: `
    <app-ideas-filter-bar
      [filters]="filters()"
      [board]="board()"
      [people]="people()"
      (changed)="changes.push($event); filters.set($event.filters)"
      (wanted)="wanted.push($event)"
    />
  `,
})
class Host {
  readonly filters = signal<IdeaFilters>({});
  readonly board = signal<IdeasBoard>(ideasBoard());
  readonly people = signal<readonly PersonRef[] | null>(null);
  readonly changes: IdeaFilterChange[] = [];
  readonly wanted: string[] = [];
}

const overlay = () => document.querySelector('.cdk-overlay-container');
const words = (each: Element) => each.textContent?.replace(/\s+/g, ' ').trim();
const checks = () => [
  ...(overlay()?.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]') ?? []),
];
const radios = () => [
  ...(overlay()?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []),
];

async function render(filters: IdeaFilters = {}, board = ideasBoard()) {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.filters.set(filters);
  fixture.componentInstance.board.set(board);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const settle = () => fixture.whenStable();
  const buttons = () => [...el.querySelectorAll<HTMLButtonElement>('button[aria-haspopup]')];
  const pills = () => buttons().map((button) => button.getAttribute('aria-label'));
  const open = async (name: RegExp) => {
    buttons()
      .find((button) => name.test(button.getAttribute('aria-label') ?? ''))!
      .click();
    await settle();
  };
  const field = () => el.querySelector<HTMLInputElement>('input[type="search"]')!;
  return { fixture, el, settle, pills, open, field, host: fixture.componentInstance };
}

describe('IdeasFilterBar', () => {
  afterEach(() => overlay()?.replaceChildren());

  it('is the app’s filter parts: Find an idea, Health, Owner, the bar’s list fields, then More', async () => {
    const { el, pills, field } = await render();
    expect(el.querySelector('app-search-field')).not.toBeNull();
    expect(el.querySelectorAll('app-filter-pill').length).toBe(6);
    expect(field().getAttribute('aria-label')).toBe('Find an idea');
    expect(pills()).toEqual(['Health', 'Owner', 'Horizon', 'Area', 'Customer segments', 'More']);
  });

  it('offers the healths and No update yet; the first pick after opening pushes, the next replace', async () => {
    const { open, settle, host } = await render();
    await open(/^Health/);
    expect(checks().map(words)).toEqual(['On track', 'At risk', 'Off track', 'No update yet']);
    checks()[1]!.click();
    await settle();
    checks()[2]!.click();
    await settle();
    expect(host.changes).toEqual([
      { filters: { health: ['at_risk'] }, push: true },
      { filters: { health: ['at_risk', 'off_track'] }, push: false },
    ]);
  });

  it('asks for the people when Owner opens, and offers Unassigned then the people', async () => {
    const { open, host, settle } = await render();
    await open(/^Owner/);
    expect(host.wanted).toEqual(['people']);
    host.people.set([IDEA_PEOPLE.anna, IDEA_PEOPLE.jan]);
    await settle();
    expect(checks().map(words)).toEqual(['Unassigned', 'Anna K.', 'Jan S.']);
    checks()[2]!.click();
    await settle();
    expect(host.changes.at(-1)).toEqual({
      filters: { owner: [IDEA_PEOPLE.jan.id] },
      push: true,
    });
  });

  it('names a field filter by its options, Not placed for the horizon, and writes it under the field’s id', async () => {
    const { open, settle, host } = await render();
    await open(/^Horizon/);
    expect(checks().map(words)).toEqual(['Now', 'Next', 'Later', 'Not placed']);
    await open(/^Area/);
    checks()[3]!.click();
    await settle();
    expect(host.changes.at(-1)!.filters).toEqual({
      fields: { [F.area.id]: [optionId(F.area, 'Billing')] },
    });
  });

  it('keeps a retired option in its menu, after the active ones, while it is held', async () => {
    const retired = { ...F.area.options[4]!, retired: true };
    const board = ideasBoard({
      fields: Object.values(F).map((field) =>
        field.id === F.area.id
          ? { ...field, options: [...field.options.slice(0, 4), retired] }
          : field,
      ),
    });
    const { open } = await render({ fields: { [F.area.id]: [retired.id] } }, board);
    await open(/^Area/);
    expect(checks().map(words)).toEqual([
      'Driver app',
      'Customer portal',
      'Planning',
      'Billing',
      'Depot',
      'No area',
    ]);
  });

  it('More offers what the bar does not hold; a pick becomes a pill with its menu open', async () => {
    const { open, settle, pills } = await render();
    await open(/^More/);
    expect(radios().map(words)).toEqual([
      'Stage',
      'Impact',
      'Effort',
      'Category',
      'Confidence',
      'Customers',
    ]);
    radios()[3]!.click();
    await settle();
    await settle();
    expect(pills()).toEqual([
      'Health',
      'Owner',
      'Horizon',
      'Area',
      'Customer segments',
      'Category',
      'More',
    ]);
    expect(checks().map(words)).toEqual([
      'Quick win',
      'New feature',
      'Large bet',
      'Unblocks the team',
      'No category',
    ]);
  });

  it('draws a filter of More that the address holds as a pill, with its values', async () => {
    const { pills, el } = await render({ stage: ['Being built'] });
    expect(pills()).toContain('Stage: Being built');
    expect(el.textContent).toContain('Being built');
  });

  it('a pill’s clear button pushes, and drops the field from the filters', async () => {
    const { el, settle, host } = await render({
      fields: { [F.area.id]: [optionId(F.area, 'Billing')] },
    });
    el.querySelector<HTMLButtonElement>('button[aria-label="Clear the filter: Area"]')!.click();
    await settle();
    expect(host.changes).toEqual([{ filters: {}, push: true }]);
  });

  it('sends the text once typing rests for 250 ms, pushing the first after focus', async () => {
    const { fixture, field, host } = await render();
    const pass = fakeClock(fixture);
    field().dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    field().value = 'sig';
    field().dispatchEvent(new Event('input'));
    await pass(249);
    expect(host.changes).toEqual([]);
    await pass(1);
    field().value = 'signal';
    field().dispatchEvent(new Event('input'));
    await pass(250);
    expect(host.changes).toEqual([
      { filters: { text: 'sig' }, push: true },
      { filters: { text: 'signal' }, push: false },
    ]);
  });

  it('keeps what is being typed when the filters come again with the same text (the board read again)', async () => {
    const { fixture, field, host } = await render();
    const pass = fakeClock(fixture);
    field().dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    field().value = 'sig';
    field().dispatchEvent(new Event('input'));
    await pass(100);
    host.filters.set({});
    await pass(10);
    expect(field().value).toBe('sig');
    await pass(250);
    expect(host.changes).toEqual([{ filters: { text: 'sig' }, push: true }]);
  });
});

describe('IdeasFilterBar, with a saved view open', () => {
  @Component({
    imports: [IdeasFilterBar],
    template: `<app-ideas-filter-bar [filters]="filters" [board]="board" [keep]="keep" />`,
  })
  class Kept {
    filters: IdeaFilters = {};
    board = ideasBoard();
    keep = false;
  }
  const retired = ideasBoard({
    fields: Object.values(F).map((field) =>
      field.id === F.area.id
        ? {
            ...field,
            options: field.options.map((option) =>
              option.label === 'Billing' ? { ...option, retired: true } : option,
            ),
          }
        : field,
    ),
  });
  async function pill(keep: boolean, values: string[]) {
    const fixture = TestBed.createComponent(Kept);
    fixture.componentInstance.filters = { fields: { [F.area.id]: values } };
    fixture.componentInstance.board = retired;
    fixture.componentInstance.keep = keep;
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    return words(el.querySelector(`app-filter-pill[data-filter="f-${F.area.id}"]`)!);
  }

  it('marks a retired option "(not found)" only with a view open', async () => {
    expect(await pill(false, [optionId(F.area, 'Billing')])).toBe('Area: Billing');
    expect(await pill(true, [optionId(F.area, 'Billing')])).toBe('Area: Billing (not found)');
  });

  it('names an option it cannot find "(not found)" with a view open', async () => {
    expect(await pill(true, ['019aa0c0-0000-7000-8000-000000000999'])).toBe(
      'Area: Unknown option (not found)',
    );
  });
});
