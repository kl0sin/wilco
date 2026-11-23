import {
  CdkDrag,
  CdkDragPlaceholder,
  CdkDragPreview,
  CdkDropList,
  CdkDropListGroup,
  type CdkDragDrop,
  type CdkDragMove,
} from '@angular/cdk/drag-drop';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import type { IssueListItem, Sprint } from '@wilco/contracts';
import { declared } from '../ui/atoms/testing';
import { BacklogList, type Moved } from './backlog-list';
import { applyPlace, menuMoves, type ListId } from './placement';
import { backlogItem, SPRINTS } from './testing';

const list = (...keys: string[]) => keys.map((key) => backlogItem(key));
const SPRINT_PICKS: Pick<Sprint, 'number' | 'name' | 'state'>[] = SPRINTS.sprints;

/** The backlog and Sprint 15 as the page draws them: two lists of one drop list group, each named by its heading. */
@Component({
  imports: [BacklogList, CdkDropListGroup],
  template: `
    <div cdkDropListGroup>
      <h2 id="h-backlog" tabindex="-1" i18n>Backlog</h2>
      <app-backlog-list
        id="backlog"
        labelledBy="h-backlog"
        [items]="backlog()"
        [sprints]="sprints()"
        [canPlan]="canPlan()"
        [dragOff]="dragOff()"
        [hasMore]="hasMore()"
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
  readonly moves: Moved[] = [];
  mores = 0;
}

async function render() {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const host = fixture.componentInstance;
  const el = fixture.nativeElement as HTMLElement;
  const [backlogList, sprintList] = fixture.debugElement
    .queryAll(By.directive(CdkDropList))
    .map((node) => node.injector.get(CdkDropList));
  const parts = fixture.debugElement
    .queryAll(By.directive(BacklogList))
    .map((node) => node.componentInstance as BacklogList);
  const rows = (index: number) => [
    ...(el.querySelectorAll('app-backlog-list')[index]?.querySelectorAll('li[data-key]') ?? []),
  ];
  const drop = (
    from: CdkDropList,
    to: CdkDropList,
    key: string,
    previousIndex: number,
    currentIndex: number,
  ) => {
    to.dropped.emit({
      previousContainer: from,
      container: to,
      previousIndex,
      currentIndex,
      item: { data: key },
      isPointerOverContainer: true,
      distance: { x: 0, y: 40 },
      dropPoint: { x: 0, y: 0 },
      event: new MouseEvent('mouseup'),
    } as unknown as CdkDragDrop<ListId, ListId, string>);
  };
  const key = (link: Element, name: string, alt = true) =>
    link.dispatchEvent(new KeyboardEvent('keydown', { key: name, altKey: alt, bubbles: true }));
  return { fixture, host, el, backlogList, sprintList, parts, rows, drop, key };
}

const announced = () => document.getElementById('wl-announcer')?.textContent ?? '';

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
    // A done row is no drag item (decision 38): only the open rows take part in a drag.
    expect(done?.classList.contains('cdk-drag')).toBe(false);
    expect(rows(1)[0]?.classList.contains('cdk-drag')).toBe(true);
  });

  it('emits the place of a drop within its list from the drop index, and nothing for a drop where the row was', async () => {
    const { host, backlogList, drop } = await render();
    drop(backlogList as CdkDropList, backlogList as CdkDropList, 'FLT-531', 2, 0);
    drop(backlogList as CdkDropList, backlogList as CdkDropList, 'FLT-529', 0, 2);
    drop(backlogList as CdkDropList, backlogList as CdkDropList, 'FLT-530', 1, 1);
    expect(host.moves).toEqual([
      {
        keys: ['FLT-531'],
        from: 'backlog',
        to: 'backlog',
        place: { before: 'FLT-529' },
        how: 'drag',
      },
      {
        keys: ['FLT-529'],
        from: 'backlog',
        to: 'backlog',
        place: { after: 'FLT-531' },
        how: 'drag',
      },
    ]);
  });

  it('emits a move into another list with its place, and at the top of an empty one', async () => {
    const { fixture, host, backlogList, sprintList, drop } = await render();
    drop(backlogList as CdkDropList, sprintList as CdkDropList, 'FLT-530', 1, 1);
    host.sprint.set([]);
    await fixture.whenStable();
    drop(backlogList as CdkDropList, sprintList as CdkDropList, 'FLT-529', 0, 0);
    expect(host.moves).toEqual([
      { keys: ['FLT-530'], from: 'backlog', to: 15, place: { after: 'FLT-512' }, how: 'drag' },
      { keys: ['FLT-529'], from: 'backlog', to: 15, place: { at: 'top' }, how: 'drag' },
    ]);
  });

  it('refuses a drop among the done rows of a sprint: it lands after the last open row', async () => {
    const { host, backlogList, sprintList, drop } = await render();
    // CDK appends the placeholder after every row when the pointer enters below them: index past the open rows.
    drop(backlogList as CdkDropList, sprintList as CdkDropList, 'FLT-531', 2, 3);
    expect(host.moves).toEqual([
      { keys: ['FLT-531'], from: 'backlog', to: 15, place: { after: 'FLT-513' }, how: 'drag' },
    ]);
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
    expect([ul.classList.contains('cdk-drop-list'), ul.getAttribute('role')]).toEqual([
      true,
      'none',
    ]);
    const more = backlog?.querySelector('.foot button') as HTMLButtonElement;
    expect(more.textContent?.trim()).toBe('Show more');
    more.click();
    expect(host.mores).toBe(1);
  });

  it('turns drag off below the breakpoint and keeps Move to', async () => {
    const { fixture, host, backlogList, rows } = await render();
    expect(backlogList?.disabled).toBe(false);
    host.dragOff.set(true);
    await fixture.whenStable();
    expect(backlogList?.disabled).toBe(true);
    expect(rows(0)[0]?.querySelector('app-backlog-handle button')).not.toBeNull();
  });

  it('shows no handle and takes no drop or step for a person who may not plan', async () => {
    const { fixture, host, backlogList, rows, key } = await render();
    host.canPlan.set(false);
    await fixture.whenStable();
    expect(rows(0).some((row) => row.querySelector('app-backlog-handle'))).toBe(false);
    expect(rows(0)[0]?.querySelector('a')?.getAttribute('aria-keyshortcuts')).toBeNull();
    expect(backlogList?.disabled).toBe(true);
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
    expect(only?.classList.contains('cdk-drag-disabled')).toBe(true);
    // With a sprint to go to, the handle is back.
    host.sprints.set(SPRINT_PICKS);
    await fixture.whenStable();
    expect(rows(0)[0]?.querySelector('app-backlog-handle button')).not.toBeNull();
  });

  it('holds the handle from the start of a drag until just after its end, so the click that ends a drag opens no menu', async () => {
    const { fixture, rows } = await render();
    const [first] = rows(0);
    const drag = fixture.debugElement
      .queryAll(By.directive(CdkDrag))
      .map((node) => node.injector.get(CdkDrag))
      .find((each) => each.data === 'FLT-529') as CdkDrag;
    const handle = first?.querySelector('app-backlog-handle button') as HTMLButtonElement;
    const menu = () => document.querySelector('[role="menu"]');
    // CDK's slot, which a drag started by hand has not made.
    vi.spyOn(drag, 'getPlaceholderElement').mockReturnValue(document.createElement('li'));
    drag.started.emit({ source: drag, event: new MouseEvent('mousedown') });
    await fixture.whenStable();
    handle.click();
    await fixture.whenStable();
    expect(menu()).toBeNull();
    drag.ended.emit({
      source: drag,
      distance: { x: 0, y: 0 },
      dropPoint: { x: 0, y: 0 },
      event: new MouseEvent('mouseup'),
    });
    handle.click();
    await fixture.whenStable();
    expect(menu()).toBeNull();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    handle.click();
    await fixture.whenStable();
    expect(menu()).not.toBeNull();
  });

  it('makes the lifted row’s hidden original inert while it is dragged, so it is no stray list item', async () => {
    const { fixture, rows } = await render();
    const [first] = rows(0);
    const drag = fixture.debugElement
      .queryAll(By.directive(CdkDrag))
      .map((node) => node.injector.get(CdkDrag))
      .find((each) => each.data === 'FLT-529') as CdkDrag;
    vi.spyOn(drag, 'getPlaceholderElement').mockReturnValue(document.createElement('li'));
    drag.started.emit({ source: drag, event: new MouseEvent('mousedown') });
    expect((first as HTMLElement).inert).toBe(true);
    drag.ended.emit({
      source: drag,
      distance: { x: 0, y: 0 },
      dropPoint: { x: 0, y: 0 },
      event: new MouseEvent('mouseup'),
    });
    expect((first as HTMLElement).inert).toBe(false);
  });

  it('lifts a row that nothing in it can take focus from, with its grip, at the width of the list it is over and hanging from the slot', async () => {
    const { fixture, backlogList, sprintList } = await render();
    const node = fixture.debugElement
      .queryAll(By.directive(CdkDrag))
      .find((each) => each.injector.get(CdkDrag).data === 'FLT-529');
    const drag = node?.injector.get(CdkDrag) as CdkDrag;
    const preview = fixture.debugElement
      .queryAllNodes(By.directive(CdkDragPreview))[0]
      ?.injector.get(CdkDragPreview) as CdkDragPreview;
    const view = preview.templateRef.createEmbeddedView({});
    view.detectChanges();
    const root = view.rootNodes.find((each) => each instanceof HTMLElement) as HTMLElement;
    document.body.append(root);
    const slot = document.createElement('li');
    vi.spyOn(drag, 'getPlaceholderElement').mockReturnValue(slot);
    const slotFoot = (bottom: number, height = 44) =>
      vi.spyOn(slot, 'getBoundingClientRect').mockReturnValue({ bottom, height } as DOMRect);
    const box = (list: CdkDropList, left: number, width: number, top = 0, bottom = 0) =>
      vi
        .spyOn(list.element.nativeElement, 'getBoundingClientRect')
        .mockReturnValue({ left, width, top, bottom } as DOMRect);
    const shift = () => [
      root.style.inlineSize,
      root.style.getPropertyValue('--lift-x'),
      root.style.getPropertyValue('--lift-y'),
      root.classList.contains('over-sprint'),
    ];
    try {
      // The lifted row is a picture: its link takes no focus while it lasts (axe aria-hidden-focus).
      expect(root.hasAttribute('inert')).toBe(true);
      expect(declared(root.querySelector('.grip') as Element, 'opacity')).toContain('1');
      expect(declared(root.querySelector('.lifted') as Element, 'translate')).toBe(
        'var(--lift-x) calc(var(--lift-y) + var(--lift-offset))',
      );
      box(backlogList as CdkDropList, 40, 691);
      box(sprintList as CdkDropList, 745, 517);
      slotFoot(320);
      // CDK puts the row's corner at the pointer: it goes back to the list's start, so it never runs past the window, and to the slot's foot.
      drag.started.emit({
        source: drag,
        event: new MouseEvent('mousedown', { clientX: 52, clientY: 300 }),
      });
      view.detectChanges();
      expect(shift()).toEqual(['691px', '-12px', '20px', false]);
      drag.entered.emit({ container: sprintList as CdkDropList, item: drag, currentIndex: 0 });
      slotFoot(422);
      node?.triggerEventHandler('cdkDragMoved', {
        source: drag,
        pointerPosition: { x: 1000, y: 400 },
      } as unknown as CdkDragMove);
      view.detectChanges();
      expect(shift()).toEqual(['517px', '-255px', '22px', true]);
      // Over an empty sprint, which draws no slot, it hangs from the middle of the lit drop area.
      box(sprintList as CdkDropList, 745, 517, 580, 680);
      slotFoot(0, 0);
      drag.entered.emit({ container: sprintList as CdkDropList, item: drag, currentIndex: 0 });
      node?.triggerEventHandler('cdkDragMoved', {
        source: drag,
        pointerPosition: { x: 1000, y: 600 },
      } as unknown as CdkDragMove);
      view.detectChanges();
      expect(shift()).toEqual(['517px', '-255px', '30px', true]);
    } finally {
      view.destroy();
      root.remove();
    }
  });

  it('keeps the dashed slot as tall as a row, so the rows around it keep their spacing', async () => {
    const { fixture, el } = await render();
    const placeholder = fixture.debugElement
      .queryAllNodes(By.directive(CdkDragPlaceholder))[0]
      ?.injector.get(CdkDragPlaceholder) as CdkDragPlaceholder;
    const view = placeholder.templateRef.createEmbeddedView({});
    const slot = view.rootNodes.find((node) => node instanceof HTMLElement) as HTMLElement;
    el.querySelector('app-backlog-list ul')?.append(slot);
    try {
      expect(declared(slot, 'min-block-size')).toBe('var(--control-xxl)');
      expect([declared(slot, 'margin'), declared(slot, 'margin-block')]).toEqual(['', '']);
    } finally {
      view.destroy();
      slot.remove();
    }
  });
});
