import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { PersonRef, Sprint } from '@wilco/contracts';
import { FilterPill } from '../ui/molecules/filter-pill';
import { FilterBar, type FilterChange } from './filter-bar';
import { NO_FILTERS, type Filters } from './filters';
import { FLEET } from './testing';

const ANNA: PersonRef = {
  id: '019aa0c0-0000-7000-8000-000000000001',
  name: 'Anna K.',
  image: null,
};
const PIOTR: PersonRef = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };
const GONE = '019aa0c0-0000-7000-8000-000000000009';

@Component({
  imports: [FilterBar],
  template: `
    <app-filter-bar
      [filters]="filters()"
      [project]="project"
      [people]="people()"
      [labels]="labels()"
      [me]="me"
      [withStatus]="withStatus()"
      [sprints]="sprints()"
      [withSprint]="withSprint()"
      (changed)="changes.push($event)"
      (wanted)="wanted.push($event)"
    />
  `,
})
class Host {
  readonly filters = signal<Filters>(NO_FILTERS);
  readonly people = signal<readonly PersonRef[] | null>(null);
  readonly labels = signal<readonly string[] | null>(null);
  readonly withStatus = signal(true);
  readonly sprints = signal<readonly Sprint[] | null>(null);
  readonly withSprint = signal(true);
  readonly project = FLEET;
  readonly me = ANNA;
  readonly changes: FilterChange[] = [];
  readonly wanted: string[] = [];
}

const sprint = (number: number, name: string, state: Sprint['state']): Sprint => ({
  number,
  name,
  goal: '',
  startDate: '2026-11-16',
  endDate: '2026-11-29',
  state,
  version: 1,
  tally: { XS: 0, S: 0, M: 0, L: 0, XL: 0, none: 0 },
});
const SPRINTS = [sprint(14, 'Route stability', 'active'), sprint(15, 'Depot floor', 'planned')];
const radios = () => [
  ...(document.querySelectorAll<HTMLElement>('.cdk-overlay-container [role="menuitemradio"]') ??
    []),
];

const overlay = () => document.querySelector('.cdk-overlay-container');
const items = () => [
  ...(overlay()?.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]') ?? []),
];
const itemTexts = () => items().map((item) => item.textContent?.replace(/\s+/g, ' ').trim());

async function render(filters: Partial<Filters> = {}) {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.filters.set({ ...NO_FILTERS, ...filters });
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const settle = () => fixture.whenStable();
  /** The pills' menu buttons, by their accessible names (a group pill's is its chevron). */
  const pills = () =>
    [...el.querySelectorAll<HTMLButtonElement>('button[aria-haspopup]')].map((button) =>
      button.getAttribute('aria-label'),
    );
  const pill = (name: RegExp) =>
    [...el.querySelectorAll<HTMLButtonElement>('button[aria-haspopup]')].find((button) =>
      name.test(button.getAttribute('aria-label') ?? ''),
    ) as HTMLButtonElement;
  const open = async (name: RegExp) => {
    pill(name).click();
    await settle();
  };
  const field = () =>
    el.querySelector<HTMLInputElement>('input[type="search"]') as HTMLInputElement;
  const host = fixture.componentInstance;
  return { fixture, el, settle, pills, pill, open, field, host };
}

describe('FilterBar', () => {
  afterEach(() => {
    vi.useRealTimers();
    overlay()?.replaceChildren();
  });

  it('shows the pills in the URL’s key order after the text field', async () => {
    const { el, pills, field } = await render();
    const order = [...el.querySelectorAll('input[type="search"], button[aria-haspopup]')];
    expect(order[0]).toBe(field());
    expect(field().getAttribute('aria-label')).toBe('Filter by title or key');
    expect(pills()).toEqual(['Status', 'Type', 'Assignee', 'Priority', 'Label', 'Sprint']);
  });

  it('leaves the Status pill out when asked to', async () => {
    const { pills, host, settle } = await render();
    host.withStatus.set(false);
    await settle();
    expect(pills()).toEqual(['Type', 'Assignee', 'Priority', 'Label', 'Sprint']);
    host.withSprint.set(false);
    await settle();
    expect(pills()).toEqual(['Type', 'Assignee', 'Priority', 'Label']);
  });

  it('offers "Not in a sprint" and each open sprint as one choice, loaded on first open', async () => {
    const { open, host, settle } = await render();
    expect(host.wanted).toEqual([]);
    await open(/^Sprint/);
    expect(host.wanted).toEqual(['sprints']);
    host.sprints.set(SPRINTS);
    await settle();
    expect(radios().map((item) => item.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Not in a sprint',
      'Route stability · active',
      'Depot floor',
    ]);
    expect(radios().map((item) => item.getAttribute('aria-checked'))).toEqual([
      'false',
      'false',
      'false',
    ]);
    radios()[1]?.click();
    host.filters.set({ ...NO_FILTERS, sprint: ['14'] });
    await open(/^Sprint/);
    expect(radios().map((item) => item.getAttribute('aria-checked'))).toEqual([
      'false',
      'true',
      'false',
    ]);
    radios()[0]?.click();
    expect(host.changes).toEqual([
      { filters: { ...NO_FILTERS, sprint: ['14'] }, push: true },
      { filters: { ...NO_FILTERS, sprint: ['backlog'] }, push: true },
    ]);
  });

  it('names the sprint pill, "Sprint 9" until the sprints arrive and "(not found)" for one that is not open', async () => {
    const backlog = await render({ sprint: ['backlog'] });
    expect(backlog.host.wanted).toEqual([]);
    expect(backlog.pills().at(-1)).toBe('Sprint: Not in a sprint');
    const { pills, host, settle, open } = await render({ sprint: ['9'] });
    expect(host.wanted).toEqual(['sprints']);
    expect(pills().at(-1)).toBe('Sprint: Sprint 9');
    host.sprints.set(SPRINTS);
    await settle();
    expect(pills().at(-1)).toBe('Sprint: Sprint 9 (not found)');
    await open(/^Sprint/);
    expect(radios().map((item) => item.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Not in a sprint',
      'Route stability · active',
      'Depot floor',
      'Sprint 9 (not found)',
    ]);
    expect(radios().at(-1)?.getAttribute('aria-checked')).toBe('true');
    host.filters.set({ ...NO_FILTERS, sprint: ['15'] });
    await settle();
    expect(pills().at(-1)).toBe('Sprint: Depot floor');
  });

  it('clears the sprint filter from its pill', async () => {
    const { el, host } = await render({ sprint: ['14'], type: ['Bug'] });
    el.querySelector<HTMLButtonElement>('button[aria-label="Clear the sprint filter"]')?.click();
    expect(host.changes).toEqual([{ filters: { ...NO_FILTERS, type: ['Bug'] }, push: true }]);
  });

  it('names a pill by its values in the project’s names, and a missing one "(not found)"', async () => {
    const { pills, host, settle } = await render({
      status: ['code REVIEW', 'Parked'],
      type: ['Bug'],
      priority: ['highest', 'low'],
      label: ['auth', 'legacy-sync'],
    });
    host.labels.set(['Auth', 'sso']);
    await settle();
    expect(pills()).toEqual([
      'Status: Code review, Parked (not found)',
      'Type: Bug',
      'Assignee',
      'Priority: Highest, Low',
      'Label: Auth, legacy-sync (not found)',
      'Sprint',
    ]);
  });

  it('pushes one history entry for the first change after a menu opens and replaces for the next', async () => {
    const { open, host, settle } = await render();
    await open(/^Status/);
    expect(itemTexts().slice(0, 3)).toEqual(['To do', 'Reopened', 'In progress']);
    items()[0]?.click();
    host.filters.set({ ...NO_FILTERS, status: ['To do'] });
    await settle();
    items()[2]?.click();
    expect(host.changes).toEqual([
      { filters: { ...NO_FILTERS, status: ['To do'] }, push: true },
      { filters: { ...NO_FILTERS, status: ['To do', 'In progress'] }, push: false },
    ]);
  });

  it('debounces the text by 250 ms and pushes on the first change after focus', async () => {
    const { field, host } = await render();
    vi.useFakeTimers();
    const type = (text: string) => {
      field().value = text;
      field().dispatchEvent(new Event('input'));
    };
    field().dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    type('ta');
    vi.advanceTimersByTime(100);
    type(' tacho ');
    vi.advanceTimersByTime(249);
    expect(host.changes).toEqual([]);
    vi.advanceTimersByTime(1);
    type('tachograph');
    vi.advanceTimersByTime(250);
    type('');
    vi.advanceTimersByTime(250);
    expect(host.changes).toEqual([
      { filters: { ...NO_FILTERS, text: 'tacho' }, push: true },
      { filters: { ...NO_FILTERS, text: 'tachograph' }, push: false },
      { filters: NO_FILTERS, push: false },
    ]);
  });

  it('clears one filter from its pill and pushes', async () => {
    const { el, host } = await render({ type: ['Bug'], status: ['Done'] });
    el.querySelector<HTMLButtonElement>('button[aria-label="Clear the type filter"]')?.click();
    expect(host.changes).toEqual([{ filters: { ...NO_FILTERS, status: ['Done'] }, push: true }]);
  });

  it('offers Me and Unassigned on top of the project’s people, loaded on first open or at once when the URL names ids', async () => {
    const { host, open, settle } = await render();
    expect(host.wanted).toEqual([]);
    await open(/^Assignee/);
    expect(host.wanted).toEqual(['people']);
    host.people.set([ANNA, PIOTR]);
    await settle();
    expect(itemTexts()).toEqual(['Me', 'Unassigned', 'Piotr']);
    const named = await render({ assignee: [PIOTR.id] });
    expect(named.host.wanted).toEqual(['people']);
    const labelled = await render({ label: ['auth'] });
    expect(labelled.host.wanted).toEqual(['labels']);
  });

  it('places the open assignee and label menus again once their people or labels arrive', async () => {
    const reposition = vi.spyOn(FilterPill.prototype, 'reposition');
    const { host, settle } = await render();
    reposition.mockClear();
    host.people.set([ANNA, PIOTR]);
    await settle();
    host.labels.set(['sso']);
    await settle();
    expect(reposition).toHaveBeenCalledTimes(2);
    vi.restoreAllMocks();
  });

  it('reads "Assignee: 1 person" until the people arrive, then names them, and an unknown one "(not found)"', async () => {
    const { pills, host, settle } = await render({ assignee: ['me', GONE] });
    expect(pills()[2]).toBe('Assignee: Me, 1 person');
    host.people.set([ANNA, PIOTR]);
    await settle();
    expect(pills()[2]).toBe('Assignee: Me, Unknown person (not found)');
    // More than one: a whole message with no number, since a computed name has no plural forms.
    const two = await render({ assignee: [GONE, PIOTR.id] });
    expect(two.pills()[2]).toBe('Assignee: several people');
  });

  it('forgets a pending text when the filters change from outside the bar, and empties the field', async () => {
    const { field, host, fixture } = await render({ status: ['Done'] });
    vi.useFakeTimers();
    field().value = 'cold';
    field().dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(100);
    // Clear filters (or Back) lands within the 250 ms: the text was never asked for.
    host.filters.set(NO_FILTERS);
    fixture.detectChanges();
    vi.advanceTimersByTime(250);
    expect([host.changes, field().value]).toEqual([[], '']);
  });

  it('keeps a pending text when the bar’s own change lands within the 250 ms', async () => {
    const { el, field, host, fixture } = await render({ type: ['Bug'] });
    vi.useFakeTimers();
    field().value = 'cold';
    field().dispatchEvent(new Event('input'));
    el.querySelector<HTMLButtonElement>('button[aria-label="Clear the type filter"]')?.click();
    host.filters.set(host.changes[0]?.filters ?? NO_FILTERS);
    fixture.detectChanges();
    vi.advanceTimersByTime(250);
    expect(host.changes.at(-1)?.filters).toEqual({ ...NO_FILTERS, text: 'cold' });
    expect(field().value).toBe('cold');
  });

  it('shows the values of status and type in the project’s order, a missing one last', async () => {
    const { pills } = await render({
      status: ['Code review', 'Gone', 'In progress'],
      type: ['Bug', 'Epic', 'Task'],
    });
    expect(pills().slice(0, 2)).toEqual([
      'Status: In progress, Code review +1 more: Gone (not found)',
      'Type: Task, Bug +1 more: Epic',
    ]);
  });

  it('treats the viewer’s own id as "Me" on the group pill, and lists them in the menu to uncheck', async () => {
    const { el, host, settle, open } = await render({ assignee: [ANNA.id] });
    host.people.set([ANNA, PIOTR]);
    await settle();
    const toggles = [...el.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')];
    expect(
      toggles.map((toggle) => [
        toggle.getAttribute('aria-label'),
        toggle.getAttribute('aria-pressed'),
      ]),
    ).toEqual([['Show issues assigned to Me', 'true']]);
    await open(/^Assignee/);
    expect(itemTexts()).toEqual(['Me', 'Unassigned', 'Anna K.', 'Piotr']);
    expect(items()[2]?.getAttribute('aria-checked')).toBe('true');
    toggles[0]?.click();
    expect(host.changes).toEqual([{ filters: NO_FILTERS, push: true }]);
  });

  it('shows "Me" and the selected people as face toggles, and toggles them with a push', async () => {
    const { el, host, settle } = await render({ assignee: ['me', PIOTR.id] });
    host.people.set([ANNA, PIOTR]);
    await settle();
    const toggles = [...el.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')];
    expect(
      toggles.map((toggle) => [
        toggle.getAttribute('aria-label'),
        toggle.getAttribute('aria-pressed'),
      ]),
    ).toEqual([
      ['Show issues assigned to Me', 'true'],
      ['Show issues assigned to Piotr', 'true'],
    ]);
    toggles[0]?.click();
    expect(host.changes).toEqual([
      { filters: { ...NO_FILTERS, assignee: [PIOTR.id] }, push: true },
    ]);
  });

  it('keeps the text field’s draft when its own filter comes back, and takes a new one from the address', async () => {
    const { field, host, fixture } = await render({ text: 'sso' });
    vi.useFakeTimers();
    expect(field().value).toBe('sso');
    field().value = 'sso ';
    field().dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(250);
    host.filters.set({ ...NO_FILTERS, text: 'sso' });
    fixture.detectChanges();
    expect(field().value).toBe('sso ');
    host.filters.set({ ...NO_FILTERS, text: 'tablet' });
    fixture.detectChanges();
    expect(field().value).toBe('tablet');
  });
});
