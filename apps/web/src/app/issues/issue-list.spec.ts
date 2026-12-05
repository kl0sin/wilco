import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { IssueListItem } from '@wilco/contracts';
import { declared } from '../ui/atoms/testing';
import { IssueList } from './issue-list';
import { fleetIssue, listItem, type } from './testing';

const items = [
  listItem(fleetIssue({ priority: 'high', size: 'M' })),
  listItem(
    fleetIssue({
      id: '019aa0c0-0000-7000-8000-000000000501',
      key: 'FLT-1450',
      title: 'Token expiry on a cold start',
    }),
  ),
];

async function render(inputs: {
  items: readonly IssueListItem[] | null;
  hasMore?: boolean;
  stagger?: boolean;
  batchStart?: number;
  busy?: boolean;
  density?: 'default' | 'compact';
  showStatus?: boolean;
  labelledBy?: string;
  epics?: boolean;
}) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(IssueList);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

/** An epic of Fleet, invented, with the prototype's long name (49 characters). */
const DRIVER = {
  key: 'FLT-180',
  title: 'Driver app works offline in tunnels and car parks',
  color: 'violet',
} as const;

/** The words that describe a row's link, in order. */
const described = (el: HTMLElement, row: Element | undefined) =>
  (row?.querySelector('a')?.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => el.querySelector(`[id="${id}"]`)?.textContent?.replace(/\s+/g, ' ').trim());

describe('IssueList', () => {
  it('lines the columns up on one grid', async () => {
    const { el } = await render({ items });
    const list = el.querySelector('ul[aria-label="Issues"]') as HTMLElement;
    const rows = [...list.querySelectorAll(':scope > li.wl-row')];
    expect(rows).toHaveLength(2);
    // The list owns the columns; every row takes them as its subgrid, so a longer key widens the key column of every row.
    expect(declared(list, 'grid-template-columns')).toContain('max-content');
    for (const row of rows) expect(declared(row, 'grid-template-columns')).toContain('subgrid');
  });

  // A row with a foot line (For you) keeps its own 10 px over its first line and under the foot line: beside a pane the row's 10 px padding would double them, and the row would grow 20 px with nothing wrapped (night CI 2026-12-04, foot-line flow).
  it('pads a row beside the preview’s pane or the docked help, but not a row with a foot line, which keeps its own insets', async () => {
    const { el } = await render({ items });
    const [plain, footed] = [...el.querySelectorAll('li.list-row')];
    footed!.querySelector('app-issue-row')!.classList.add('footed');
    for (const beside of ['reserve', 'wl-with-help']) {
      el.classList.add(beside);
      expect([declared(plain!, 'padding-block'), declared(footed!, 'padding-block')]).toEqual([
        'var(--space-10)',
        '',
      ]);
      el.classList.remove(beside);
    }
  });

  it('draws skeleton rows while the items are null', async () => {
    const { el } = await render({ items: null });
    expect([
      el.querySelector('ul[aria-label="Issues"]'),
      el.querySelectorAll('.wl-row').length,
      el.querySelectorAll('.wl-row .wl-skeleton').length > 0,
      el.querySelector('a, button'),
    ]).toEqual([null, 6, true, null]);
    expect(el.querySelector('.wl-list')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('offers Show more inside the card foot without a number and emits more', async () => {
    const { el, fixture } = await render({ items, hasMore: true });
    const more = el.querySelector('.wl-card > .foot button') as HTMLButtonElement;
    const card = more.closest('.wl-card');
    expect([
      more.textContent?.trim(),
      card?.querySelector('ul[aria-label="Issues"]') !== null,
    ]).toEqual(['Show more', true]);
    let asked = 0;
    fixture.componentInstance.more.subscribe(() => asked++);
    more.click();
    expect(asked).toBe(1);
    fixture.componentRef.setInput('hasMore', false);
    await fixture.whenStable();
    expect(el.querySelector('.foot')).toBeNull();
  });

  it('fades the rows in only after a skeleton', async () => {
    const { el, fixture } = await render({ items });
    const list = () => el.querySelector('ul[aria-label="Issues"]') as HTMLElement;
    expect(list().classList.contains('wl-stagger')).toBe(false);
    fixture.componentRef.setInput('stagger', true);
    await fixture.whenStable();
    expect([
      list().classList.contains('wl-stagger'),
      (list().children[1] as HTMLElement).style.getPropertyValue('--i'),
    ]).toEqual([true, '1']);
  });

  it('gives the link of a row to focus by its place, or null past the end', async () => {
    const { fixture, el } = await render({ items });
    expect([fixture.componentInstance.link(1), fixture.componentInstance.link(2)]).toEqual([
      el.querySelectorAll('a')[1],
      null,
    ]);
  });

  it('staggers a page that arrived from its own first row, whatever came before it', async () => {
    const three = [
      ...items,
      listItem(fleetIssue({ id: '019aa0c0-0000-7000-8000-000000000502', key: 'FLT-1451' })),
    ];
    const { el } = await render({ items: three, stagger: true, batchStart: 1 });
    // Rows before the batch (the first page, a quick-added one) keep 0: they are in the page already and do not replay.
    expect(
      [...el.querySelectorAll<HTMLElement>('ul > li')].map((row) =>
        row.style.getPropertyValue('--i'),
      ),
    ).toEqual(['0', '0', '1']);
  });

  it('keeps the list a list where its bullets are gone (Safari drops the role of a ul without them)', async () => {
    const { el } = await render({ items });
    expect(el.querySelector('ul[aria-label="Issues"]')?.getAttribute('role')).toBe('list');
  });

  it('says the list is busy while a filter change is on its way, and nothing otherwise', async () => {
    const { fixture, el } = await render({ items });
    const list = () => el.querySelector('ul[aria-label="Issues"]');
    expect(list()?.hasAttribute('aria-busy')).toBe(false);
    fixture.componentRef.setInput('busy', true);
    await fixture.whenStable();
    expect(list()?.getAttribute('aria-busy')).toBe('true');
  });

  it('lays the backlog out in the compact density: a lead column, closer columns, no status (backlog-c frame 01)', async () => {
    const { el } = await render({ items, density: 'compact', showStatus: false });
    const list = el.querySelector('ul') as HTMLElement;
    expect(list.classList.contains('compact')).toBe(true);
    expect(declared(list, 'grid-template-columns')).toContain('[lead-start]');
    expect(declared(list, 'column-gap')).toContain('var(--space-12)');
    expect(el.querySelector('.status')).toBeNull();
    // Priority for High and Highest only, as the backlog draws it: the first issue is High, the second Medium.
    expect(
      [...el.querySelectorAll('.priority')].map(
        (cell) => cell.querySelector('[role="img"]')?.getAttribute('aria-label') ?? null,
      ),
    ).toEqual(['High priority', null]);
  });

  it('is named by a heading when one names it, and by "Issues" otherwise', async () => {
    const { el } = await render({ items, labelledBy: 'backlog-heading' });
    const list = el.querySelector('ul') as HTMLElement;
    expect([list.getAttribute('aria-labelledby'), list.getAttribute('aria-label')]).toEqual([
      'backlog-heading',
      null,
    ]);
  });

  it('holds the head and the empty text the page gives it inside its card, the head over skeleton rows too', async () => {
    @Component({
      imports: [IssueList],
      template: `<app-issue-list [items]="items()"
        ><p listHead i18n>Your order: what is on top is worked on next.</p>
        <p listEmpty i18n>Nothing waiting.</p></app-issue-list
      >`,
    })
    class Host {
      readonly items = signal<readonly IssueListItem[] | null>(null);
    }
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const card = () => el.querySelector('.wl-card') as HTMLElement;
    expect(card().firstElementChild?.textContent).toBe(
      'Your order: what is on top is worked on next.',
    );
    expect(card().textContent).not.toContain('Nothing waiting.');
    fixture.componentInstance.items.set([]);
    await fixture.whenStable();
    expect([card().querySelector('ul'), card().textContent?.includes('Nothing waiting.')]).toEqual([
      null,
      true,
    ]);
    fixture.componentInstance.items.set(items);
    await fixture.whenStable();
    expect(card().textContent).not.toContain('Nothing waiting.');
    expect(card().querySelectorAll('li').length).toBe(2);
  });

  // Epics plan task 2.4: the issue list's Epic column, after the title (before size and face), the name cut inside it.
  it('draws the epic in a column of its own after the title, said first in the row’s description', async () => {
    const withEpic = [listItem(fleetIssue({ parent: DRIVER })), ...items.slice(1)];
    const { el } = await render({ items: withEpic, epics: true });
    const [first, second] = [...el.querySelectorAll('li.wl-row')];
    // The column's tag, and the glyph alone that takes its place under 640 on the row's first line.
    const tags = [...(first?.querySelectorAll('.epic app-epic-tag, app-epic-tag.narrow') ?? [])];
    expect(
      tags.map((tag) => [
        tag.getAttribute('data-color'),
        tag.getAttribute('data-name'),
        tag.getAttribute('title'),
      ]),
    ).toEqual([
      ['violet', 'shown', DRIVER.title],
      ['violet', 'hidden', DRIVER.title],
    ]);
    // The cell holds the column on a row with no epic too, so the titles line up.
    expect([
      second?.querySelector('.epic') !== null,
      second?.querySelector('app-epic-tag'),
    ]).toEqual([true, null]);
    expect(described(el, first)[0]).toBe(`Epic: ${DRIVER.title}.`);
    expect(described(el, second)).not.toContain(undefined);
    expect(described(el, second).some((words) => words?.startsWith('Epic'))).toBe(false);
  });

  // One list's quiet epic row is One list's alone (epics design): here an epic is a row as any other.
  it('draws an epic’s own row as any row: its type glyph in its colour, its title, its priority and face', async () => {
    const epic = fleetIssue({
      key: DRIVER.key,
      title: DRIVER.title,
      type: type('Epic'),
      epicColor: DRIVER.color,
      priority: 'high',
    });
    const { el } = await render({ items: [listItem(epic)], epics: true });
    const row = el.querySelector('li.wl-row');
    expect([
      row
        ?.querySelector<SVGElement>('app-type-icon svg')
        ?.style.getPropertyValue('--type-icon-tone'),
      row?.querySelector('app-epic-tag'),
      row?.querySelector('.title')?.classList.contains('quiet'),
      row?.querySelector('.priority')?.classList.contains('kept'),
      row?.querySelector('.face')?.classList.contains('kept'),
    ]).toEqual([`var(--epic-${DRIVER.color}-ink)`, null, false, false, false]);
  });

  it('has no Epic column in a project without an epic type', async () => {
    const { el } = await render({ items: [listItem(fleetIssue({ parent: DRIVER }))] });
    expect([el.querySelector('.epic'), el.querySelector('app-epic-tag')]).toEqual([null, null]);
  });
});
