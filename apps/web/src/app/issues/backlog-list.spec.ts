import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import type { IssueListItem, Sprint } from '@wilco/contracts';
import { declared } from '../ui/atoms/testing';
import { BacklogList, motionName, type Moved } from './backlog-list';
import { applyPlace, menuMoves, type ListId } from './placement';
import { backlogItem, SPRINTS, type } from './testing';

const list = (...keys: string[]) => keys.map((key) => backlogItem(key));
const SPRINT_PICKS: Pick<Sprint, 'number' | 'name' | 'state'>[] = SPRINTS.sprints;

/** The backlog and Sprint 15 as the page draws them: two lists, lanes of the page's drag, each named by its heading. */
@Component({
  imports: [BacklogList],
  template: `
    <div>
      <h2 id="h-backlog" tabindex="-1" i18n>Backlog</h2>
      <app-backlog-list
        id="backlog"
        labelledBy="h-backlog"
        [items]="backlog()"
        [sprints]="sprints()"
        [canPlan]="canPlan()"
        [dragOff]="dragOff()"
        [hasMore]="hasMore()"
        [epics]="epics()"
        [filtered]="filtered()"
        (moved)="moves.push($event)"
        (more)="mores = mores + 1"
        ><p listEmpty class="said" i18n>Nothing waiting.</p></app-backlog-list
      >
      <h3 id="h-15" tabindex="-1" i18n>Sprint 15</h3>
      <app-backlog-list
        [id]="15"
        labelledBy="h-15"
        [items]="sprint()"
        [sprints]="sprints()"
        [canPlan]="canPlan()"
        [epics]="epics()"
        [filtered]="filtered()"
        (moved)="moves.push($event)"
        ><p listEmpty class="said" i18n>
          Drop issues here, or use Move to on an issue.
        </p></app-backlog-list
      >
    </div>
  `,
})
class Host {
  readonly sprints = signal(SPRINT_PICKS);
  readonly backlog = signal<IssueListItem[]>(list('FLT-529', 'FLT-530', 'FLT-531'));
  readonly sprint = signal<IssueListItem[]>([
    ...list('FLT-512', 'FLT-513'),
    backlogItem('FLT-503', { done: true }),
  ]);
  readonly canPlan = signal(true);
  readonly dragOff = signal(false);
  readonly hasMore = signal(false);
  readonly epics = signal(false);
  readonly filtered = signal(false);
  readonly moves: Moved[] = [];
  mores = 0;
}

async function render() {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const host = fixture.componentInstance;
  const el = fixture.nativeElement as HTMLElement;
  const parts = fixture.debugElement
    .queryAll(By.directive(BacklogList))
    .map((node) => node.componentInstance as BacklogList);
  const rows = (index: number) => [
    ...(el.querySelectorAll('app-backlog-list')[index]?.querySelectorAll('li[data-key]') ?? []),
  ];
  const key = (link: Element, name: string, alt = true) =>
    link.dispatchEvent(new KeyboardEvent('keydown', { key: name, altKey: alt, bubbles: true }));
  return { fixture, host, el, parts, rows, key };
}

const announced = () => document.getElementById('wl-announcer')?.textContent ?? '';

describe('motionName', () => {
  it('names each list for a running reorder: the backlog, a sprint, and a group by its epic', () => {
    expect([motionName('backlog'), motionName(14)]).toEqual(['backlog', 'sprint-14']);
    expect([motionName('epic:FLT-180'), motionName('epic:none')]).toEqual([
      'epic-FLT-180',
      'epic-none',
    ]);
  });
});

describe('BacklogList', () => {
  afterEach(() => document.querySelector('.cdk-overlay-container')?.replaceChildren());

  it('names the list by its heading and draws each row as wave C draws it, without a status', async () => {
    const { el, rows } = await render();
    const ul = el.querySelector('app-backlog-list ul') as HTMLElement;
    expect([ul.getAttribute('role'), ul.getAttribute('aria-labelledby')]).toEqual([
      'list',
      'h-backlog',
    ]);
    expect(rows(0).map((row) => row.querySelector('a app-issue-key')?.textContent?.trim())).toEqual(
      ['FLT-529', 'FLT-530', 'FLT-531'],
    );
    expect(el.querySelector('app-issue-row .status')).toBeNull();
    // One grid with the issue list's compact density (mockups report C1-B3).
    expect(declared(ul, 'grid-template-columns')).toContain('[lead-start]');
  });

  it('shows a row’s labels after its title as words inside its link, out of its name, said in its description, and none on a row without labels', async () => {
    const { el, host, fixture, rows } = await render();
    host.backlog.set([
      backlogItem('FLT-529', { labels: ['driver app', 'proof of delivery', 'customer reported'] }),
      backlogItem('FLT-530'),
    ]);
    await fixture.whenStable();
    const [labelled, bare] = rows(0) as [HTMLElement, HTMLElement];
    const link = labelled.querySelector('a') as HTMLAnchorElement;
    const chips = link.querySelector('.title-cell app-label-chips') as HTMLElement;
    expect(chips.getAttribute('aria-hidden')).toBe('true');
    expect(
      [...chips.querySelectorAll('app-chip.label')].map((chip) => chip.textContent?.trim()),
    ).toEqual(['driver app', 'proof of delivery', 'customer reported']);
    // Words only: the backlog has no label filter, so a press on them opens the issue like the rest of the row.
    expect(chips.querySelector('button')).toBeNull();
    const described = (link.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent?.trim());
    expect(described).toContain('Labels: driver app, proof of delivery, customer reported.');
    expect(bare.querySelector('app-label-chips')).toBeNull();
    expect(bare.querySelector('a')?.getAttribute('aria-describedby')).not.toContain('labels');
    expect(el.querySelector('app-issue-row .title')?.textContent?.trim()).toBe('Issue FLT-529');
  });

  it('gives each open row a handle after its link, with the shortcut on both, and a done row neither', async () => {
    const { rows } = await render();
    const [first] = rows(0);
    const link = first?.querySelector('a') as HTMLAnchorElement;
    const handle = first?.querySelector('app-backlog-handle button') as HTMLButtonElement;
    expect(handle.getAttribute('aria-label')).toBe('Move FLT-529');
    expect(link.getAttribute('aria-keyshortcuts')).toBe('Alt+ArrowUp Alt+ArrowDown');
    expect(handle.getAttribute('aria-keyshortcuts')).toBe('Alt+ArrowUp Alt+ArrowDown');
    const done = rows(1)[2];
    expect(done?.querySelector('app-backlog-handle')).toBeNull();
    expect(done?.querySelector('a')?.getAttribute('aria-keyshortcuts')).toBeNull();
    // A done row is no drag item (decision 38): only the open rows lift and count as slots.
    expect(done?.hasAttribute('data-still')).toBe(true);
    expect(rows(1)[0]?.hasAttribute('data-still')).toBe(false);
    expect(rows(1)[0]?.classList.contains('movable')).toBe(true);
    // Each card is a lane of the page's drag, its list the zone of the list's id.
    expect(rows(1)[0]?.closest('[data-zone]')?.getAttribute('data-zone')).toBe('15');
    expect(rows(1)[0]?.closest('[data-lane]')).not.toBeNull();
  });

  it('draws no grip: the whole row is the drag, its Move to button draws "more" after the link; a done row keeps its type glyph, quiet, its status said', async () => {
    const { fixture, rows } = await render();
    const [first] = rows(0);
    const icons = fixture.debugElement
      .queryAll(By.css('app-backlog-handle app-icon'))
      .map((icon) => (icon.componentInstance as { name: () => string }).name());
    expect([...new Set(icons)]).toEqual(['more']);
    expect(fixture.debugElement.queryAll(By.css('li.wl-row app-icon')).length).toBe(icons.length);
    expect([
      first?.querySelector('a ~ app-backlog-handle') !== null,
      first?.querySelector('app-type-icon.type') !== null,
      first?.querySelector('app-status-glyph'),
    ]).toEqual([true, true, null]);
    const done = rows(1)[2];
    const link = done?.querySelector('a');
    const described = (link?.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent?.trim());
    expect([
      done?.querySelector('app-type-icon.type svg')?.getAttribute('data-icon'),
      done?.querySelector('app-status-glyph'),
      done?.querySelector('.lead'),
      done?.querySelector('.title')?.classList.contains('quiet'),
      described[0],
    ]).toEqual(['task', null, null, true, 'Done']);
  });

  it('moves a row one place with Alt+ArrowUp and Alt+ArrowDown on its link or its handle, and nothing for a plain arrow', async () => {
    const { host, rows, key } = await render();
    const [, middle] = rows(0);
    key(middle?.querySelector('a') as Element, 'ArrowUp');
    key(middle?.querySelector('app-backlog-handle button') as Element, 'ArrowDown');
    key(middle?.querySelector('a') as Element, 'ArrowDown', false);
    expect(host.moves).toEqual([
      {
        keys: ['FLT-530'],
        from: 'backlog',
        to: 'backlog',
        place: { before: 'FLT-529' },
        how: 'step',
      },
      {
        keys: ['FLT-530'],
        from: 'backlog',
        to: 'backlog',
        place: { after: 'FLT-531' },
        how: 'step',
      },
    ]);
  });

  it('says a row is already at the top or the bottom and sends nothing; a done row takes no step', async () => {
    const { host, rows, key } = await render();
    key(rows(0)[0]?.querySelector('a') as Element, 'ArrowUp');
    await vi.waitFor(() => expect(announced()).toBe('FLT-529 is already at the top.'));
    key(rows(1)[1]?.querySelector('a') as Element, 'ArrowDown');
    await vi.waitFor(() => expect(announced()).toBe('FLT-513 is already at the bottom.'));
    key(rows(1)[2]?.querySelector('a') as Element, 'ArrowUp');
    expect(host.moves).toEqual([]);
  });

  it('labels Move to with the moves of the row, the sprints by name and the active one so, and emits the move picked', async () => {
    const { fixture, host, rows } = await render();
    (rows(1)[0]?.querySelector('app-backlog-handle button') as HTMLButtonElement).click();
    await fixture.whenStable();
    const items = [...document.querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"]')];
    expect(items.map((item) => item.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Move down',
      'To the bottom',
      'Sprint 14 · active',
      'Backlog',
    ]);
    items[3]?.click();
    await fixture.whenStable();
    expect(host.moves).toEqual([
      { keys: ['FLT-512'], from: 15, to: 'backlog', place: { at: 'top' }, how: 'menu' },
    ]);
  });

  it('offers every move of a drag in the Move to menu', () => {
    // Every place a drag can reach (each slot of each list), reached with Move up, Move down, the ends and the other lists, picked again and again.
    const start = new Map<ListId, IssueListItem[]>([
      ['backlog', list('FLT-1', 'FLT-2', 'FLT-3')],
      [14, list('FLT-4', 'FLT-5')],
      [15, []],
    ]);
    const sprints = [{ number: 14 }, { number: 15 }];
    const where = (lists: ReadonlyMap<ListId, readonly IssueListItem[]>, key: string) => {
      for (const [id, items] of lists) {
        const index = items.findIndex((item) => item.key === key);
        if (index >= 0) return `${id}:${index}`;
      }
      return '';
    };
    for (const key of ['FLT-1', 'FLT-2', 'FLT-3', 'FLT-4', 'FLT-5']) {
      const seen = new Set<string>([where(start, key)]);
      let frontier = [start as ReadonlyMap<ListId, readonly IssueListItem[]>];
      while (frontier.length) {
        const next: ReadonlyMap<ListId, readonly IssueListItem[]>[] = [];
        for (const lists of frontier) {
          const from = where(lists, key).split(':')[0] as string;
          const id: ListId = from === 'backlog' ? 'backlog' : Number(from);
          for (const move of menuMoves(id, lists.get(id) ?? [], key, sprints)) {
            const after = applyPlace(lists, [key], move.to, move.place);
            const at = where(after, key);
            if (!seen.has(at)) {
              seen.add(at);
              next.push(after);
            }
          }
        }
        frontier = next;
      }
      // Its own list's every slot, and every slot of each other list (one more row there).
      const expected = new Set<string>();
      for (const [id, items] of start) {
        const holds = items.some((item) => item.key === key);
        const slots = holds ? items.length : items.length + 1;
        for (let i = 0; i < slots; i++) expected.add(`${id}:${i}`);
      }
      expect(seen).toEqual(expected);
    }
  });

  it('draws the empty text whole, still a drop target, and Show more without a number', async () => {
    const { fixture, host, el } = await render();
    host.sprint.set([]);
    host.hasMore.set(true);
    await fixture.whenStable();
    const [backlog, sprint] = [...el.querySelectorAll('app-backlog-list')];
    expect(sprint?.querySelector('.said')?.textContent?.trim()).toBe(
      'Drop issues here, or use Move to on an issue.',
    );
    // The list stays, so the empty sprint takes a drop (backlog-c frame 11), with no list role while it holds nothing.
    const ul = sprint?.querySelector('ul') as HTMLElement;
    expect([ul.getAttribute('data-zone'), ul.getAttribute('role')]).toEqual(['15', 'none']);
    const more = backlog?.querySelector('.foot button') as HTMLButtonElement;
    expect(more.textContent?.trim()).toBe('Show more');
    more.click();
    expect(host.mores).toBe(1);
  });

  it('turns drag off below the breakpoint and keeps Move to', async () => {
    const { fixture, host, rows } = await render();
    expect(rows(0)[0]?.hasAttribute('data-still')).toBe(false);
    host.dragOff.set(true);
    await fixture.whenStable();
    expect(rows(0)[0]?.hasAttribute('data-still')).toBe(true);
    expect(rows(0)[0]?.classList.contains('movable')).toBe(false);
    expect(rows(0)[0]?.querySelector('app-backlog-handle button')).not.toBeNull();
  });

  it('shows no handle and takes no drop or step for a person who may not plan', async () => {
    const { fixture, host, rows, key } = await render();
    host.canPlan.set(false);
    await fixture.whenStable();
    expect(rows(0).some((row) => row.querySelector('app-backlog-handle'))).toBe(false);
    expect(rows(0)[0]?.querySelector('a')?.getAttribute('aria-keyshortcuts')).toBeNull();
    expect(rows(0).every((row) => row.hasAttribute('data-still'))).toBe(true);
    key(rows(0)[1]?.querySelector('a') as Element, 'ArrowUp');
    expect(host.moves).toEqual([]);
  });

  it('puts focus on a row it holds, on its link or its handle, and on its heading', async () => {
    const { parts } = await render();
    const [backlog] = parts;
    expect(backlog?.focusRow('FLT-530', 'link')).toBe(true);
    expect(document.activeElement?.closest('li')?.getAttribute('data-key')).toBe('FLT-530');
    expect(document.activeElement?.tagName).toBe('A');
    expect(backlog?.focusRow('FLT-531', 'handle')).toBe(true);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Move FLT-531');
    expect(backlog?.focusRow('FLT-512', 'link')).toBe(false);
    backlog?.focusHeading();
    expect(document.activeElement?.id).toBe('h-backlog');
  });

  it('gives a row with nowhere to go no handle, no shortcut and no drag', async () => {
    const { fixture, host, rows } = await render();
    host.backlog.set(list('FLT-529'));
    host.sprints.set([]);
    await fixture.whenStable();
    const [only] = rows(0);
    expect(only?.querySelector('app-backlog-handle')).toBeNull();
    expect(only?.querySelector('a')?.getAttribute('aria-keyshortcuts')).toBeNull();
    expect(only?.hasAttribute('data-still')).toBe(true);
    // With a sprint to go to, the handle is back.
    host.sprints.set(SPRINT_PICKS);
    await fixture.whenStable();
    expect(rows(0)[0]?.querySelector('app-backlog-handle button')).not.toBeNull();
  });

  // Epics plan task 2.4: One list's Epic column and an epic's quiet row; a sprint's rows carry the tag with its name hidden after the title.
  describe('epics', () => {
    const DRIVER = {
      key: 'FLT-180',
      title: 'Driver app works offline in tunnels and car parks',
      color: 'violet',
    } as const;
    const described = (el: HTMLElement, row: Element | undefined) =>
      (row?.querySelector('a')?.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .map((id) => el.querySelector(`[id="${id}"]`)?.textContent?.replace(/\s+/g, ' ').trim());

    it('draws One list’s Epic column, empty for a row with no epic only beside its labels', async () => {
      const { host, fixture, el, rows } = await render();
      host.epics.set(true);
      host.backlog.set([
        backlogItem('FLT-529', { parent: DRIVER }),
        backlogItem('FLT-530', { labels: ['depot'] }),
        backlogItem('FLT-531'),
      ]);
      await fixture.whenStable();
      const [first, second, third] = rows(0);
      expect(
        [...(first?.querySelectorAll('.epic app-epic-tag, app-epic-tag.narrow') ?? [])].map((tag) =>
          tag.getAttribute('data-name'),
        ),
      ).toEqual(['shown', 'hidden']);
      // The labels end where the Epic column starts on every row; a bare row's title takes the room.
      expect([
        second?.querySelector('.meta .labels + .epic') !== null,
        second?.querySelector('app-epic-tag'),
        third?.querySelector('.meta'),
      ]).toEqual([true, null, null]);
      expect(described(el, first)[0]).toBe(`Epic: ${DRIVER.title}.`);
    });

    it('draws an epic’s own row quietly: its type glyph in its own colour on the type’s box (no tile), the title quiet, priority and face hidden with their columns kept', async () => {
      const { host, fixture, rows } = await render();
      host.epics.set(true);
      host.backlog.set([
        backlogItem('FLT-180', {
          title: DRIVER.title,
          type: type('Epic'),
          epicColor: 'violet',
          priority: 'high',
        }),
      ]);
      await fixture.whenStable();
      const [row] = rows(0);
      const glyph = row?.querySelector<SVGElement>('app-type-icon.type svg');
      expect([
        glyph?.getAttribute('data-icon'),
        glyph?.style.getPropertyValue('--type-icon-tone'),
        glyph?.getAttribute('aria-label'),
        row?.querySelector('app-epic-tag'),
        row?.querySelector('.title')?.classList.contains('quiet'),
        row?.querySelector('.priority')?.classList.contains('kept'),
        row?.querySelector('.face')?.classList.contains('kept'),
      ]).toEqual(['epic', 'var(--epic-violet-ink)', 'Epic', null, true, true, true]);
    });

    it('puts a sprint row’s tag after its title with the name hidden, and gives the sprint no column', async () => {
      const { host, fixture, el, rows } = await render();
      host.epics.set(true);
      host.sprint.set([backlogItem('FLT-512', { parent: DRIVER })]);
      await fixture.whenStable();
      const [row] = rows(1);
      expect([
        row?.querySelector('.epic'),
        [...(row?.querySelectorAll('.title-cell app-epic-tag') ?? [])].map((tag) =>
          tag.getAttribute('data-name'),
        ),
      ]).toEqual([null, ['hidden']]);
      expect(described(el, row)[0]).toBe(`Epic: ${DRIVER.title}.`);
    });

    it('draws no epic where the project has no epic type', async () => {
      const { host, fixture, el } = await render();
      host.backlog.set([backlogItem('FLT-529', { parent: DRIVER })]);
      await fixture.whenStable();
      expect([el.querySelector('.epic'), el.querySelector('app-epic-tag')]).toEqual([null, null]);
    });
  });

  describe('under a filter (filters design, "Moves under a filter")', () => {
    const menu = async (fixture: { whenStable(): Promise<unknown> }, row: Element | undefined) => {
      (row?.querySelector('app-backlog-handle button') as HTMLButtonElement).click();
      await fixture.whenStable();
      return [...document.querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"]')].map(
        (item) => item.textContent?.replace(/\s+/g, ' ').trim(),
      );
    };
    afterEach(() => document.querySelector('.cdk-overlay-container')?.replaceChildren());

    it('offers To the top and To the bottom for the first and last rows shown, since hidden rows may lie beyond them', async () => {
      const { fixture, host, rows } = await render();
      host.filtered.set(true);
      await fixture.whenStable();
      expect(await menu(fixture, rows(0)[0])).toEqual([
        'Move down',
        'To the top',
        'To the bottom',
        'Sprint 14 · active',
        'Sprint 15',
      ]);
    });

    it('says the filtered edge sentences at the first and last rows shown, and sends nothing', async () => {
      const { fixture, host, rows, key } = await render();
      host.filtered.set(true);
      await fixture.whenStable();
      key(rows(0)[0]?.querySelector('a') as Element, 'ArrowUp');
      await vi.waitFor(() =>
        expect(announced()).toBe(
          'FLT-529 is the first issue your filters show. To the top in Move to puts it above every issue.',
        ),
      );
      key(rows(0)[2]?.querySelector('a') as Element, 'ArrowDown');
      await vi.waitFor(() =>
        expect(announced()).toBe(
          'FLT-531 is the last issue your filters show. To the bottom in Move to puts it below every issue.',
        ),
      );
      host.hasMore.set(true);
      await fixture.whenStable();
      key(rows(0)[2]?.querySelector('a') as Element, 'ArrowDown');
      await vi.waitFor(() =>
        expect(announced()).toBe(
          'FLT-531 is the last issue shown. Show more shows the issues after it.',
        ),
      );
      expect(host.moves).toEqual([]);
    });
  });
});
