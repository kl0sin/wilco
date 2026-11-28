import type { CdkDragDrop } from '@angular/cdk/drag-drop';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ANNOUNCE_DELAY_MS } from '../atoms/announce';
import { ReorderList, ReorderRowBelow, ReorderRowEnd, ReorderRowTemplate } from './reorder-list';

interface Kind {
  id: string;
  name: string;
}
const kind = (n: number, name: string): Kind => ({
  id: `019aa0c0-0000-7000-8000-00000000010${n}`,
  name,
});
/** A browser whose view transitions take types, as the reorder motion needs. */
const TYPED = { prototype: { types: null } };
const TASK = kind(1, 'Task');
const INCIDENT = kind(2, 'Incident');
const BUG = kind(3, 'Bug');
const EPIC = kind(4, 'Epic');

@Component({
  imports: [ReorderList, ReorderRowTemplate, ReorderRowEnd, ReorderRowBelow],
  template: `
    <app-reorder-list
      label="Issue types"
      i18n-label
      [items]="items()"
      [nameOf]="nameOf"
      [idOf]="idOf"
      [busy]="busy()"
      [disabled]="disabled()"
      [framed]="framed()"
      [dense]="dense()"
      (moved)="moves.push($event)"
    >
      <ng-template appReorderRow [appReorderRowOf]="items()" let-item let-index="index">
        <span class="name">{{ item.name }}</span><span class="index">{{ index }}</span>
      </ng-template>
      <ng-template appReorderRowEnd [appReorderRowEndOf]="items()" let-item>
        <button type="button" class="more" i18n>More for {{ item.name }}</button>
      </ng-template>
      <ng-template appReorderRowBelow [appReorderRowBelowOf]="items()" let-item>
        @if (item.name === 'Bug') {
          <p class="note" i18n>Fixes keep their word.</p>
        }
      </ng-template>
    </app-reorder-list>
  `,
})
class Host {
  readonly items = signal<readonly Kind[]>([TASK, INCIDENT, BUG, EPIC]);
  readonly busy = signal(false);
  readonly disabled = signal(false);
  readonly framed = signal(true);
  readonly dense = signal(false);
  readonly moves: { from: number; to: number }[] = [];
  readonly nameOf = (item: Kind) => item.name;
  readonly idOf = (item: Kind) => item.id;
}

const announced = () => document.getElementById('wl-announcer')?.textContent ?? '';

async function render(items?: readonly Kind[]) {
  const fixture = TestBed.createComponent(Host);
  if (items) fixture.componentInstance.items.set(items);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const names = () => [...el.querySelectorAll('li .name')].map((node) => node.textContent);
  const button = (name: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (node) => node.getAttribute('aria-label') === name,
    );
  /** The page's part: it sends the move, is busy while it runs, and puts the answer's order in. */
  const answer = async (order: readonly Kind[] | null) => {
    const host = fixture.componentInstance;
    host.busy.set(true);
    await fixture.whenStable();
    if (order) host.items.set(order);
    host.busy.set(false);
    await fixture.whenStable();
  };
  return { fixture, el, names, button, answer, host: fixture.componentInstance };
}

describe('ReorderList', () => {
  afterEach(() => vi.restoreAllMocks());

  it('renders each item through the row template with its index', async () => {
    const { el, names } = await render();
    expect(names()).toEqual(['Task', 'Incident', 'Bug', 'Epic']);
    expect([...el.querySelectorAll('li .index')].map((node) => node.textContent)).toEqual([
      '0',
      '1',
      '2',
      '3',
    ]);
    const list = el.querySelector('ul');
    expect(list?.getAttribute('aria-label')).toBe('Issue types');
    // The end template comes after the Move buttons, as drawn.
    const row = el.querySelectorAll('li')[1];
    const order = [...(row?.querySelectorAll('button') ?? [])].map(
      (node) => node.getAttribute('aria-label') ?? node.textContent?.trim(),
    );
    expect(order).toEqual(['Move Incident up', 'Move Incident down', 'More for Incident']);
  });

  it('in a menu panel is dense: 34 px rows with no hairline, the Move buttons kept for the keyboard and touch and shown on hover and focus', async () => {
    const { el, fixture, button } = await render();
    expect(el.querySelector('app-reorder-list')?.classList.contains('dense')).toBe(false);
    fixture.componentInstance.dense.set(true);
    await fixture.whenStable();
    expect(el.querySelector('app-reorder-list')?.classList.contains('dense')).toBe(true);
    expect(button('Move Incident up')).toBeDefined();
  });

  it('moves an item up and down with its buttons and emits from and to', async () => {
    const { button, host, answer } = await render();
    button('Move Bug up')?.click();
    expect(host.moves).toEqual([{ from: 2, to: 1 }]);
    await answer([TASK, BUG, INCIDENT, EPIC]);
    button('Move Task down')?.click();
    expect(host.moves.at(-1)).toEqual({ from: 0, to: 1 });
  });

  it('has no Move up on the first row and no Move down on the last', async () => {
    const { button } = await render();
    expect([button('Move Task up'), button('Move Epic down')]).toEqual([undefined, undefined]);
    expect([button('Move Task down'), button('Move Epic up')].every(Boolean)).toBe(true);
  });

  it('shows no buttons for one item', async () => {
    const { el } = await render([TASK]);
    expect(el.querySelectorAll('li button[aria-label^="Move"]').length).toBe(0);
  });

  it('shows the pending order at once and announces "Bug moved to position 2" only once the answer has the same order', async () => {
    const { fixture, names, button, host } = await render();
    vi.useFakeTimers();
    button('Move Bug up')?.click();
    host.busy.set(true);
    fixture.detectChanges();
    expect(names()).toEqual(['Task', 'Bug', 'Incident', 'Epic']);
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS * 2);
    expect(announced()).toBe('');
    host.items.set([TASK, BUG, INCIDENT, EPIC]);
    host.busy.set(false);
    fixture.detectChanges();
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS);
    expect(announced()).toBe('Bug moved to position 2.');
    expect(names()).toEqual(['Task', 'Bug', 'Incident', 'Epic']);
  });

  it('slides back and announces "Bug was not moved." when the answer keeps the old order', async () => {
    const { fixture, names, button, host } = await render();
    vi.useFakeTimers();
    button('Move Bug up')?.click();
    host.busy.set(true);
    fixture.detectChanges();
    host.busy.set(false);
    fixture.detectChanges();
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS);
    expect(names()).toEqual(['Task', 'Incident', 'Bug', 'Epic']);
    expect(announced()).toBe('Bug was not moved.');
  });

  it('keeps the controls in place with aria-disabled while busy and ignores their clicks', async () => {
    const { fixture, button, host } = await render();
    host.busy.set(true);
    await fixture.whenStable();
    const up = button('Move Bug up');
    expect(up?.getAttribute('aria-disabled')).toBe('true');
    up?.click();
    expect(host.moves).toEqual([]);
  });

  it('keeps focus on the pressed button after a move', async () => {
    const { button, answer } = await render();
    button('Move Bug up')?.focus();
    button('Move Bug up')?.click();
    await answer([TASK, BUG, INCIDENT, EPIC]);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Move Bug up');
  });

  it('moves focus to the row’s other Move button when the pressed one is gone (first or last position)', async () => {
    const { button, answer } = await render();
    button('Move Incident up')?.focus();
    button('Move Incident up')?.click();
    await answer([INCIDENT, TASK, BUG, EPIC]);
    expect(button('Move Incident up')).toBeUndefined();
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Move Incident down');
    button('Move Bug down')?.focus();
    button('Move Bug down')?.click();
    await answer([INCIDENT, TASK, EPIC, BUG]);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Move Bug up');
  });

  it('drops a drag with from and to', async () => {
    const { fixture, names, host } = await render();
    const list = fixture.debugElement.children[0]?.componentInstance as ReorderList<Kind>;
    (
      list as unknown as {
        drop(event: Pick<CdkDragDrop<unknown>, 'previousIndex' | 'currentIndex'>): void;
      }
    ).drop({
      previousIndex: 3,
      currentIndex: 0,
    });
    fixture.detectChanges();
    expect(host.moves).toEqual([{ from: 3, to: 0 }]);
    expect(names()).toEqual(['Epic', 'Task', 'Incident', 'Bug']);
    // A drop where it was picked up is no move.
    (
      list as unknown as {
        drop(event: Pick<CdkDragDrop<unknown>, 'previousIndex' | 'currentIndex'>): void;
      }
    ).drop({
      previousIndex: 1,
      currentIndex: 1,
    });
    expect(host.moves).toHaveLength(1);
  });

  it('keeps the drag handle out of the tab order and hidden from assistive technology', async () => {
    const { el } = await render();
    const handles = [...el.querySelectorAll<HTMLElement>('[cdkDragHandle], .handle')];
    expect(handles.length).toBe(4);
    expect(
      handles.every(
        (handle) => handle.getAttribute('aria-hidden') === 'true' && handle.tabIndex < 0,
      ),
    ).toBe(true);
  });

  it('skips the view transition under reduced motion', async () => {
    const start = vi.fn(({ update }: { update: () => void }) => {
      update();
      return { finished: Promise.resolve() };
    });
    Object.assign(document, { startViewTransition: start });
    const media = vi.fn(
      (query: string) => ({ matches: query.includes('reduce') }) as MediaQueryList,
    );
    vi.stubGlobal('matchMedia', media);
    vi.stubGlobal('ViewTransition', TYPED);
    const { button, names, fixture } = await render();
    button('Move Bug up')?.click();
    fixture.detectChanges();
    expect(start).not.toHaveBeenCalled();
    expect(names()).toEqual(['Task', 'Bug', 'Incident', 'Epic']);
    // Motion allowed: the move runs inside a view transition.
    media.mockImplementation(() => ({ matches: false }) as MediaQueryList);
    button('Move Epic up')?.click();
    await fixture.whenStable();
    expect(start).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
    delete (document as { startViewTransition?: unknown }).startViewTransition;
  });

  it('names its rows for the slide only, through the reorder motion', async () => {
    let release = () => undefined as void;
    Object.assign(document, {
      startViewTransition: ({ update }: { update: () => void }) => {
        const finished = new Promise<void>((resolve) => (release = resolve)).then(update);
        return { finished, updateCallbackDone: finished };
      },
    });
    vi.stubGlobal('matchMedia', () => ({ matches: false }) as MediaQueryList);
    vi.stubGlobal('ViewTransition', TYPED);
    const { el, button, fixture } = await render();
    const named = () =>
      [...el.querySelectorAll<HTMLElement>('li[data-id]')].map((row) =>
        row.style.getPropertyValue('view-transition-name'),
      );
    expect(named().every((name) => name === '')).toBe(true);
    button('Move Bug up')?.click();
    await Promise.resolve();
    expect(named().every((name) => name.startsWith('row-'))).toBe(true);
    release();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    expect(named().every((name) => name === '')).toBe(true);
    vi.unstubAllGlobals();
    delete (document as { startViewTransition?: unknown }).startViewTransition;
  });

  it('keeps focus on the pressed button through the slide and the slide back, motion allowed', async () => {
    // As the browser does: the update runs a frame later, after the old state was captured.
    const updates: Promise<void>[] = [];
    Object.assign(document, {
      startViewTransition: ({ update, types }: { update: () => void; types: string[] }) => {
        // The reorder type keeps the page transition's rules and the page's root out of the slide.
        expect(types).toEqual(['reorder']);
        const done = new Promise<void>((resolve) => setTimeout(resolve, 16)).then(update);
        updates.push(done);
        return { finished: done, updateCallbackDone: done };
      },
    });
    vi.stubGlobal('matchMedia', () => ({ matches: false }) as MediaQueryList);
    vi.stubGlobal('ViewTransition', TYPED);
    const { fixture, button, names, host } = await render();
    const focused = () => document.activeElement?.getAttribute('aria-label');
    button('Move Bug up')?.focus();
    button('Move Bug up')?.click();
    host.busy.set(true);
    // The slide starts a moment after the press (withReorderMotion renders the rows' names first).
    await Promise.resolve();
    await Promise.all(updates);
    await fixture.whenStable();
    expect(names()).toEqual(['Task', 'Bug', 'Incident', 'Epic']);
    expect(focused()).toBe('Move Bug up');
    // The answer keeps the old order: Bug slides back, focus still on its Move up.
    host.busy.set(false);
    await fixture.whenStable();
    await Promise.all(updates);
    await fixture.whenStable();
    expect(names()).toEqual(['Task', 'Incident', 'Bug', 'Epic']);
    expect(focused()).toBe('Move Bug up');
    vi.unstubAllGlobals();
    delete (document as { startViewTransition?: unknown }).startViewTransition;
  });

  it('gives the Move buttons of a row edited in place way to its editor', async () => {
    @Component({
      imports: [ReorderList, ReorderRowTemplate],
      template: `
        <app-reorder-list
          label="Issue types"
          i18n-label
          [items]="items"
          [nameOf]="nameOf"
          [idOf]="idOf"
          [editing]="editing"
        >
          <ng-template appReorderRow [appReorderRowOf]="items" let-item
            ><span class="name">{{ item.name }}</span></ng-template
          >
        </app-reorder-list>
      `,
    })
    class Editing {
      readonly items = [TASK, INCIDENT, BUG];
      readonly editing = INCIDENT.id;
      readonly nameOf = (item: Kind) => item.name;
      readonly idOf = (item: Kind) => item.id;
    }
    const fixture = TestBed.createComponent(Editing);
    await fixture.whenStable();
    const labels = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].map(
      (node) => node.getAttribute('aria-label'),
    );
    expect(labels).toEqual(['Move Task down', 'Move Bug up']);
  });

  it('shows no handle and no buttons when disabled', async () => {
    const { fixture, el, host } = await render();
    host.disabled.set(true);
    await fixture.whenStable();
    expect(el.querySelectorAll('.handle, button[aria-label^="Move"]').length).toBe(0);
    expect(el.querySelectorAll('li').length).toBe(4);
  });

  it('draws its own card unless it sits in one the page draws', async () => {
    const { fixture, el, host } = await render();
    expect(el.querySelector('ul')?.classList.contains('bare')).toBe(false);
    host.framed.set(false);
    await fixture.whenStable();
    expect(el.querySelector('ul')?.classList.contains('bare')).toBe(true);
    expect(el.querySelectorAll('li').length).toBe(4);
  });

  it('draws what goes under a row after its buttons, across the row', async () => {
    const { el } = await render();
    const bug = [...el.querySelectorAll('li')].find(
      (row) => row.querySelector('.name')?.textContent === 'Bug',
    );
    const below = bug?.querySelector('.below');
    expect(below?.textContent?.trim()).toBe('Fixes keep their word.');
    // After the Move buttons in the reading order.
    expect(below?.previousElementSibling?.classList.contains('end')).toBe(true);
    expect(el.querySelectorAll('.note').length).toBe(1);
  });
});
