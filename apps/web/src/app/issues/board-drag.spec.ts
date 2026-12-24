import type { BoardCard, Status } from '@wilco/contracts';
import {
  BoardDrag,
  isDrag,
  slotAt,
  travelTilt,
  type BoardDrop,
  type BoardDragHooks,
} from './board-drag';
import { DRAG_NARROW, edgeScroll, edgeSpeed, keptIn } from './pointer-drag';
import { BOARD, status } from './testing';

/** A pointer event as the browser sends it; jsdom has no PointerEvent, so a MouseEvent carries the pointer's type. */
function pointer(type: string, x: number, y: number, pointerType = 'mouse'): MouseEvent {
  const event = new MouseEvent(type, {
    button: 0,
    clientX: x,
    clientY: y,
    bubbles: true,
    cancelable: true,
  });
  Object.defineProperty(event, 'pointerType', { value: pointerType });
  return event;
}

const box = (top: number, left = 0, height = 80, width = 300) =>
  ({
    top,
    left,
    height,
    width,
    bottom: top + height,
    right: left + width,
    x: left,
    y: top,
  }) as DOMRect;

/** Two lanes, To do (two cards) and In progress (one), as the page draws them, each card 80 px tall with 10 px between; jsdom draws nothing, so every box is set here. */
function board() {
  const todo = status('To do');
  const progress = status('In progress');
  const root = document.createElement('div');
  root.innerHTML = `
    <section data-lane class="todo"><h2>To do</h2><ol data-zone="${todo.id}">
      <li data-key="FLT-527" class="movable"><a class="title" id="t1" href="/issues/FLT-527">One</a><button class="handle">Move</button></li>
      <li data-key="FLT-501" class="movable"><a class="title" href="/issues/FLT-501">Two</a></li>
    </ol></section>
    <section data-lane class="progress"><h2>In progress</h2><ol data-zone="${progress.id}">
      <li data-key="FLT-509" class="movable"><a class="title" href="/issues/FLT-509">Three</a></li>
    </ol></section>`;
  document.body.append(root);
  const lanes = {
    todo: root.querySelector('.todo') as HTMLElement,
    progress: root.querySelector('.progress') as HTMLElement,
  };
  const tops = new Map<Element, number>();
  for (const [lane, left] of [
    [lanes.todo, 0],
    [lanes.progress, 320],
  ] as const) {
    lane.getBoundingClientRect = () => box(0, left, 600);
    const zone = lane.querySelector('ol') as HTMLElement;
    zone.getBoundingClientRect = () => box(40, left, 560);
  }
  // Each card's top follows its place among the visible items of its list.
  const place = (li: HTMLElement) => {
    const list = li.parentElement as HTMLElement;
    // The backlog's line (pointer-drag's `line`) takes no room.
    const visible = [...list.children].filter(
      (each) => !(each as HTMLElement).hidden && !each.classList.contains('wl-line'),
    );
    const left = list.closest('.progress') ? 320 : 0;
    return box(40 + visible.indexOf(li) * 90, left);
  };
  const watch = (li: HTMLElement) => {
    li.getBoundingClientRect = () => place(li);
    Object.defineProperty(li, 'offsetTop', { get: () => place(li).top - 40 });
    Object.defineProperty(li, 'offsetHeight', { get: () => 80 });
  };
  root.querySelectorAll<HTMLElement>('li').forEach(watch);
  const under = { el: null as Element | null };
  Object.assign(document, { elementFromPoint: () => under.el });
  const cards = [...BOARD.cards];
  const card = (key: string) => cards.find((each) => each.key === key);
  const seen: { lifted: string[]; dropped: BoardDrop[]; landed: number } = {
    lifted: [],
    dropped: [],
    landed: 0,
  };
  const refuse = new Set<string>();
  const hooks = {
    card: (key: string) => {
      const found = card(key) ?? (BOARD.cards[0] as BoardCard);
      return { ...found, key, status: key === 'FLT-509' ? progress : todo } as BoardCard;
    },
    status: (id: string) => [todo, progress].find((each) => each.id === id) as Status | undefined,
    accepts: (_card: BoardCard, to: Status) => !refuse.has(to.id),
    enabled: vi.fn(() => true),
    reduced: () => true,
    lifted: (c: BoardCard) => seen.lifted.push(c.key),
    dropped: (d: BoardDrop) => seen.dropped.push(d),
    landed: () => seen.landed++,
    render: vi.fn(),
  };
  const drag = new BoardDrag(root, hooks);
  const item = (key: string) =>
    root.querySelector<HTMLElement>(`li[data-key="${key}"]`) as HTMLElement;
  return { root, lanes, drag, hooks, seen, refuse, under, item, tops, todo, progress, watch };
}

describe('the board drag', () => {
  let made: ReturnType<typeof board>;
  afterEach(() => {
    made?.drag.destroy();
    made?.root.remove();
    document.querySelectorAll('.wl-lifted').forEach((each) => each.remove());
  });

  describe('its arithmetic', () => {
    it('finds the slot under the pointer as if the hole were not there', () => {
      const items = [
        { top: 0, height: 80 },
        { top: 90, height: 80 },
        { top: 180, height: 80 },
      ];
      expect(slotAt(items, null, 10)).toBe(0);
      expect(slotAt(items, null, 50)).toBe(1);
      expect(slotAt(items, null, 300)).toBe(3);
      // A preview 90 px tall above the second card pushed it down: the same pointer asks for the same slot.
      const pushed = [
        { top: 0, height: 80 },
        { top: 180, height: 80 },
      ];
      expect(slotAt(pushed, { top: 90, height: 90 }, 120)).toBe(1);
      // Below the pushed card's middle as if the hole were gone (180 - 90 + 40 = 130): the next slot, which keeps the preview from swinging back.
      expect(slotAt(pushed, { top: 90, height: 90 }, 150)).toBe(2);
      expect(slotAt(pushed, { top: 90, height: 90 }, 129)).toBe(1);
      expect(slotAt(pushed, { top: 90, height: 90 }, 131)).toBe(2);
      // A card above the hole is not shifted.
      expect(slotAt(pushed, { top: 200, height: 90 }, 39)).toBe(0);
      expect(slotAt(items.slice(0, 2), null, 120)).toBe(1);
      expect(slotAt([], null, 10)).toBe(0);
    });

    it('leans the lifted card with the pointer’s speed, never past twice its rest', () => {
      expect(travelTilt(0, 0)).toBe(0);
      expect(travelTilt(0, 4)).toBeCloseTo(0.9);
      expect(travelTilt(0, 400)).toBe(3);
      expect(travelTilt(0, -400)).toBe(-3);
    });

    it('takes five pixels of travel for a drag, less is a click', () => {
      expect(isDrag(3, 3)).toBe(false);
      expect(isDrag(3, 4)).toBe(true);
    });

    it('scrolls faster the closer the pointer is to an edge, not at all outside the band, and slowly under reduced motion', () => {
      expect(edgeSpeed(0, false)).toBe(0);
      expect(edgeSpeed(-10, false)).toBe(0);
      expect(edgeSpeed(16, false)).toBe(210);
      expect(edgeSpeed(32, false)).toBe(420);
      expect(edgeSpeed(64, false)).toBe(840);
      expect(edgeSpeed(200, false)).toBe(840);
      expect(edgeSpeed(16, true)).toBe(60);
      expect(edgeSpeed(64, true)).toBe(240);
      expect(edgeSpeed(200, true)).toBe(240);
    });

    it('scrolls the innermost container whose edge the pointer is near and that can still go that way, and nothing far from every edge', () => {
      // The board's strip (inner) inside the page (the window, 1000 × 700), both scrolled part of the way.
      const strip = {
        left: 100,
        top: 200,
        right: 900,
        bottom: 700,
        scrollLeft: 300,
        scrollTop: 100,
        maxLeft: 600,
        maxTop: 200,
      };
      const page = {
        left: 0,
        top: 0,
        right: 1000,
        bottom: 700,
        scrollLeft: 0,
        scrollTop: 50,
        maxLeft: 0,
        maxTop: 100,
      };
      // Far from every edge: nothing.
      expect(edgeScroll([strip, page], 500, 450, false)).toEqual({ x: null, y: null });
      // 16 px from the strip's bottom (which is the window's): the strip, down.
      expect(edgeScroll([strip, page], 500, 684, false)).toEqual({
        x: null,
        y: { box: 0, speed: 630 },
      });
      // The strip at its end: the page takes over.
      expect(edgeScroll([{ ...strip, scrollTop: 200 }, page], 500, 684, false)).toEqual({
        x: null,
        y: { box: 1, speed: 630 },
      });
      // Both at their ends: nothing, so a held pointer never pushes past the end.
      expect(
        edgeScroll(
          [
            { ...strip, scrollTop: 200 },
            { ...page, scrollTop: 100 },
          ],
          500,
          684,
          false,
        ),
      ).toEqual({ x: null, y: null });
      // Near the strip's top (the window's middle): the strip, up; the page's own top is far.
      expect(edgeScroll([strip, page], 500, 216, false)).toEqual({
        x: null,
        y: { box: 0, speed: -630 },
      });
      // At the strip's top and already at its start: nothing (the page's top is far).
      expect(edgeScroll([{ ...strip, scrollTop: 0 }, page], 500, 216, false)).toEqual({
        x: null,
        y: null,
      });
      // Near the strip's right edge: sideways, slowly under reduced motion; the page cannot go sideways.
      expect(edgeScroll([strip, page], 884, 450, true)).toEqual({
        x: { box: 0, speed: 180 },
        y: null,
      });
      expect(edgeScroll([{ ...strip, scrollLeft: 600 }, page], 884, 450, false)).toEqual({
        x: null,
        y: null,
      });
      // Outside the strip (over the filter bar above it), far from the page's edges: nothing.
      expect(edgeScroll([strip, page], 500, 150, false)).toEqual({ x: null, y: null });
      // A container that cannot scroll at all is passed over.
      expect(edgeScroll([{ ...strip, maxTop: 0, scrollTop: 0 }, page], 500, 684, false)).toEqual({
        x: null,
        y: { box: 1, speed: 630 },
      });
    });
  });

  describe('a press during a reorder’s slide, which reaches the list (its rows are pictures then)', () => {
    let slid = () => undefined as void;
    beforeEach(() => {
      const finished = new Promise<void>((resolve) => (slid = resolve));
      Object.defineProperty(document, 'activeViewTransition', {
        configurable: true,
        get: () => ({ finished, types: new Set(['reorder']) }),
      });
    });
    afterEach(() => {
      delete (document as { activeViewTransition?: unknown }).activeViewTransition;
    });

    it('is the press of the card under it once the slide ends, while the button is still down', async () => {
      made = board();
      const { lanes, item, seen, under } = made;
      lanes.todo.querySelector('ol')?.dispatchEvent(pointer('pointerdown', 100, 150));
      window.dispatchEvent(pointer('pointermove', 110, 160));
      expect([seen.lifted, made.drag.state]).toEqual([[], 'waiting']);
      under.el = item('FLT-501').querySelector('a');
      slid();
      await Promise.resolve();
      expect(made.drag.state).toBe('pressed');
      window.dispatchEvent(pointer('pointermove', 112, 162));
      expect(seen.lifted).toEqual(['FLT-501']);
    });

    it('is nothing when the button came up during the slide', async () => {
      made = board();
      const { lanes, item, seen, under } = made;
      lanes.todo.querySelector('ol')?.dispatchEvent(pointer('pointerdown', 100, 150));
      window.dispatchEvent(pointer('pointerup', 100, 150));
      under.el = item('FLT-501').querySelector('a');
      slid();
      await Promise.resolve();
      window.dispatchEvent(pointer('pointermove', 120, 170));
      expect([seen.lifted, made.drag.state]).toEqual([[], 'idle']);
    });

    it('waits the same when the slide has not drawn its first frame and the press went to the document', async () => {
      made = board();
      const { item, seen, under } = made;
      document.documentElement.dispatchEvent(pointer('pointerdown', 100, 150));
      expect(made.drag.state).toBe('waiting');
      under.el = item('FLT-501').querySelector('a');
      slid();
      await Promise.resolve();
      window.dispatchEvent(pointer('pointermove', 112, 162));
      expect(seen.lifted).toEqual(['FLT-501']);
    });
  });

  it('picks a card up anywhere on it once the mouse travels, leaving a quiet ghost and a copy that is no card', () => {
    made = board();
    const { item, seen, root } = made;
    item('FLT-527')
      .querySelector('a')
      ?.dispatchEvent(pointer('pointerdown', 100, 60));
    window.dispatchEvent(pointer('pointermove', 102, 61));
    expect(seen.lifted).toEqual([]);
    window.dispatchEvent(pointer('pointermove', 110, 70));
    expect(seen.lifted).toEqual(['FLT-527']);
    expect(made.drag.state).toBe('lifted');
    const ghost = item('FLT-527');
    expect(ghost.classList.contains('wl-ghost')).toBe(true);
    expect(ghost.inert).toBe(true);
    expect(ghost.dataset['ghost']).toBe('FLT-527 was here. Escape puts it back.');
    const copy = document.querySelector('.wl-lifted') as HTMLElement;
    expect(copy.parentElement).toBe(document.body);
    expect(copy.getAttribute('aria-hidden')).toBe('true');
    expect(copy.inert).toBe(true);
    expect(copy.hasAttribute('data-key')).toBe(false);
    expect(copy.querySelector('[id]')).toBeNull();
    // Lookups by key find the one real card.
    expect(document.querySelectorAll('li[data-key="FLT-527"]')).toHaveLength(1);
    expect(root.ownerDocument.documentElement.classList.contains('wl-dragging')).toBe(true);
  });

  it('lifts no still item (a done row, a row with nowhere to go) and counts none as a slot, and stops the browser’s own drag of an item’s link', () => {
    made = board();
    const { item, seen } = made;
    item('FLT-501').setAttribute('data-still', '');
    item('FLT-501').dispatchEvent(pointer('pointerdown', 100, 150));
    window.dispatchEvent(pointer('pointermove', 140, 190));
    expect(seen.lifted).toEqual([]);
    window.dispatchEvent(pointer('pointerup', 140, 190));
    // The other card dropped below the still one asks for slot 0 of the open items: the still one is no slot.
    item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60));
    window.dispatchEvent(pointer('pointermove', 110, 70));
    window.dispatchEvent(pointer('pointermove', 110, 260));
    window.dispatchEvent(pointer('pointerup', 110, 260));
    expect(seen.dropped.at(-1)).toMatchObject({ index: 0, within: true, previousIndex: 0 });
    const native = new Event('dragstart', { bubbles: true, cancelable: true });
    item('FLT-527').querySelector('a')?.dispatchEvent(native);
    expect(native.defaultPrevented).toBe(true);
  });

  it('leans the lifted item by the page’s resting tilt and gives focus back to the page’s handle', () => {
    made = board();
    made.drag.destroy();
    const handle = document.createElement('app-backlog-handle');
    handle.innerHTML = '<button type="button">Move FLT-501</button>';
    made.item('FLT-501').append(handle);
    const drag = new BoardDrag(made.root, {
      ...made.hooks,
      reduced: () => false,
      tilt: 0.5,
      handle: 'app-backlog-handle',
    });
    try {
      (handle.firstElementChild as HTMLElement).focus();
      made.item('FLT-501').dispatchEvent(pointer('pointerdown', 100, 150));
      // Straight down: no travel to the side, so the copy rests on the page's tilt.
      window.dispatchEvent(pointer('pointermove', 100, 160));
      window.dispatchEvent(pointer('pointermove', 100, 162));
      const copy = document.querySelector('.wl-lifted') as HTMLElement;
      expect(copy.style.getPropertyValue('--wl-tilt')).toBe('-0.50deg');
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      document
        .querySelector('.wl-lifted')
        ?.getAnimations?.()
        .forEach((each) => each.finish());
      drag.destroy();
      expect(document.activeElement).toBe(handle.firstElementChild);
    } finally {
      drag.destroy();
    }
  });

  it('opens the issue on a plain click: a press under the threshold is no drag, and its click goes through', () => {
    made = board();
    const link = made.item('FLT-527').querySelector('a') as HTMLAnchorElement;
    link.dispatchEvent(pointer('pointerdown', 100, 60));
    window.dispatchEvent(pointer('pointermove', 102, 62));
    window.dispatchEvent(pointer('pointerup', 102, 62));
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.addEventListener('click', (event) => event.preventDefault());
    const reached = vi.fn();
    link.addEventListener('click', reached);
    link.dispatchEvent(click);
    expect(reached).toHaveBeenCalled();
    expect(made.seen.lifted).toEqual([]);
  });

  it('picks a card up from a label chip once the press travels, and lets a press under the threshold filter by it', () => {
    made = board();
    const chip = document.createElement('button');
    chip.dataset['lifts'] = '';
    made.item('FLT-501').append(chip);
    const filtered = vi.fn();
    chip.addEventListener('click', filtered);
    chip.dispatchEvent(pointer('pointerdown', 100, 150));
    window.dispatchEvent(pointer('pointermove', 102, 151));
    window.dispatchEvent(pointer('pointerup', 102, 151));
    chip.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(filtered).toHaveBeenCalledTimes(1);
    expect(made.seen.lifted).toEqual([]);
    chip.dispatchEvent(pointer('pointerdown', 100, 150));
    window.dispatchEvent(pointer('pointermove', 140, 190));
    expect(made.seen.lifted).toEqual(['FLT-501']);
    made.under.el = made.lanes.progress.querySelector('ol');
    window.dispatchEvent(pointer('pointerup', 400, 200));
    chip.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(filtered).toHaveBeenCalledTimes(1);
  });

  it('starts nothing for a person who may not move cards, on a card waiting for the move panel, or on a field', () => {
    made = board();
    made.hooks.enabled.mockReturnValue(false);
    made.item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60));
    window.dispatchEvent(pointer('pointermove', 140, 90));
    expect(made.seen.lifted).toEqual([]);
    made.hooks.enabled.mockReturnValue(true);
    window.dispatchEvent(pointer('pointerup', 140, 90));
    made.item('FLT-501').classList.add('pending');
    made.item('FLT-501').dispatchEvent(pointer('pointerdown', 100, 150));
    window.dispatchEvent(pointer('pointermove', 140, 190));
    expect(made.seen.lifted).toEqual([]);
  });

  it('lights the lane under the pointer and stands the preview with "Lands here" at the slot, then drops there on release', () => {
    made = board();
    const { item, lanes, under, seen, progress } = made;
    item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60));
    window.dispatchEvent(pointer('pointermove', 400, 50));
    under.el = lanes.progress.querySelector('ol');
    // Above the middle of FLT-509 (top 40, 80 tall): the first slot.
    window.dispatchEvent(pointer('pointermove', 400, 60));
    expect(lanes.progress.classList.contains('wl-lit')).toBe(true);
    expect(lanes.todo.classList.contains('wl-lit')).toBe(false);
    const preview = lanes.progress.querySelector('.wl-preview') as HTMLElement;
    expect(preview.nextElementSibling).toBe(item('FLT-509'));
    expect(preview.querySelector('.wl-lands')?.textContent).toBe('Lands here');
    expect(preview.getAttribute('aria-hidden')).toBe('true');
    expect(preview.hasAttribute('data-key')).toBe(false);
    window.dispatchEvent(pointer('pointerup', 400, 60));
    expect(seen.dropped).toEqual([
      expect.objectContaining({
        to: progress,
        index: 0,
        within: false,
        previousIndex: 0,
        outside: false,
      }),
    ]);
    expect(seen.dropped[0]?.card.key).toBe('FLT-527');
    expect(made.hooks.render).toHaveBeenCalled();
    expect(seen.landed).toBe(1);
    expect(document.querySelector('.wl-lifted, .wl-preview, .wl-ghost')).toBeNull();
    expect(lanes.progress.classList.contains('wl-lit')).toBe(false);
    expect(item('FLT-527').inert).toBe(false);
  });

  it('takes the nearest lane of a group when the pointer is between its lanes (the Done column under its sections)', () => {
    made = board();
    const { item, lanes, under, root } = made;
    const group = document.createElement('div');
    group.setAttribute('data-lanes', '');
    root.append(group);
    group.append(lanes.progress);
    item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60));
    under.el = group;
    window.dispatchEvent(pointer('pointermove', 400, 900));
    expect(lanes.progress.classList.contains('wl-lit')).toBe(true);
    expect(lanes.progress.querySelector('.wl-preview')).not.toBeNull();
  });

  it("takes the open Done column's space below its sections as a target too: the panel outside the lanes' group", () => {
    made = board();
    const { item, lanes, under, root } = made;
    const panel = document.createElement('app-board-done-panel');
    const group = document.createElement('aside');
    group.setAttribute('data-lanes', '');
    panel.append(group);
    root.append(panel);
    group.append(lanes.progress);
    item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60));
    under.el = panel;
    window.dispatchEvent(pointer('pointermove', 400, 700));
    expect(lanes.progress.classList.contains('wl-lit')).toBe(true);
    window.dispatchEvent(pointer('pointerup', 400, 700));
    expect(made.seen.dropped).toEqual([expect.objectContaining({ outside: false })]);
  });

  it("gives focus back after a drop and after Escape: the card's link, or its handle when the handle had it", () => {
    made = board();
    const { item, lanes, under } = made;
    const link = item('FLT-527').querySelector('a') as HTMLAnchorElement;
    const lift = (key: string, y: number) => {
      item(key).dispatchEvent(pointer('pointerdown', 100, y));
      under.el = lanes.progress.querySelector('ol');
      window.dispatchEvent(pointer('pointermove', 400, 60));
      // Lifting makes the card inert, which drops focus to the page.
      (document.activeElement as HTMLElement | null)?.blur();
    };
    link.focus();
    lift('FLT-527', 60);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.activeElement).toBe(link);
    lift('FLT-527', 60);
    window.dispatchEvent(pointer('pointerup', 400, 60));
    expect(document.activeElement).toBe(link);
    const handle = document.createElement('app-board-handle');
    handle.innerHTML = '<button type="button">Move FLT-501</button>';
    item('FLT-501').append(handle);
    (handle.firstElementChild as HTMLElement).focus();
    lift('FLT-501', 150);
    window.dispatchEvent(pointer('pointerup', 400, 60));
    expect(document.activeElement).toBe(handle.firstElementChild);
  });

  it("drops on a lane that shows none of its cards (the folded Done column's rail) as on any lane, and gives focus to that lane's own control, the card being off screen", () => {
    made = board();
    const { item, root, under, seen, progress } = made;
    const rail = document.createElement('div');
    rail.setAttribute('data-lane', '');
    rail.innerHTML = `<ul data-zone="${progress.id}" data-sorting="off"></ul><button type="button" data-lane-focus>Show the Done column</button>`;
    root.append(rail);
    const zone = rail.querySelector('ul') as HTMLElement;
    zone.getBoundingClientRect = () => box(14, 900, 40, 52);
    item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60));
    under.el = rail.querySelector('button');
    window.dispatchEvent(pointer('pointermove', 920, 300));
    expect(rail.classList.contains('wl-lit')).toBe(true);
    // The page writes the move: the card leaves its column and the rail shows nothing of it.
    made.hooks.dropped = (d: BoardDrop) => {
      item(d.card.key).remove();
      return seen.dropped.push(d);
    };
    window.dispatchEvent(pointer('pointerup', 920, 300));
    expect(seen.dropped).toEqual([
      expect.objectContaining({ to: progress, index: 0, within: false, outside: false }),
    ]);
    expect(seen.dropped[0]?.above).toBeUndefined();
    expect(seen.dropped[0]?.below).toBeUndefined();
    expect(document.activeElement).toBe(rail.querySelector('button'));
    expect(rail.classList.contains('wl-lit')).toBe(false);
  });

  it('flies the card into a slot less than half its width (the folded rail) at its own size, shrinking and fading, and into a wide slot as before', () => {
    made = board();
    const { item, root, under, lanes, seen, progress } = made;
    made.hooks.reduced = () => false;
    const rail = document.createElement('div');
    rail.setAttribute('data-lane', '');
    rail.innerHTML = `<ul data-zone="${progress.id}" data-sorting="off"></ul><button type="button" data-lane-focus>Show the Done column</button>`;
    root.append(rail);
    const flights: Keyframe[][] = [];
    const release = (to: Element, slot: DOMRect) => {
      const clone = document.querySelector('.wl-lifted') as HTMLElement;
      const flight = {} as Animation;
      clone.animate = ((frames: Keyframe[]) => {
        flights.push(frames);
        return flight;
      }) as unknown as typeof clone.animate;
      (to.querySelector('.wl-preview') as HTMLElement).getBoundingClientRect = () => slot;
      window.dispatchEvent(pointer('pointerup', 920, 300));
      flight.onfinish?.call(flight, {} as AnimationPlaybackEvent);
    };
    item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60));
    under.el = rail.querySelector('button');
    window.dispatchEvent(pointer('pointermove', 920, 300));
    release(rail, box(14, 900, 40, 52));
    expect(flights[0]?.[1]).toEqual({
      left: `${900 + (52 - 300) / 2}px`,
      top: `${14 + (40 - 80) / 2}px`,
      width: '300px',
      height: '80px',
      transform: 'scale(0.173)',
      opacity: 0,
    });
    item('FLT-501').dispatchEvent(pointer('pointerdown', 100, 150));
    under.el = lanes.progress.querySelector('ol');
    window.dispatchEvent(pointer('pointermove', 400, 60));
    release(lanes.progress, box(40, 320));
    expect(flights[1]?.[1]).toEqual({
      left: '320px',
      top: '40px',
      width: '300px',
      height: '80px',
      transform: 'none',
    });
    expect(seen.dropped).toHaveLength(2);
  });

  it('refuses a drop on a lane that shows none of its cards as on any lane: nothing lit, the card put back', () => {
    made = board();
    const { item, root, under, seen, refuse, progress } = made;
    const rail = document.createElement('div');
    rail.setAttribute('data-lane', '');
    rail.innerHTML = `<ul data-zone="${progress.id}" data-sorting="off"></ul><button type="button" data-lane-focus>Show the Done column</button>`;
    root.append(rail);
    refuse.add(progress.id);
    item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60));
    under.el = rail.querySelector('button');
    window.dispatchEvent(pointer('pointermove', 920, 300));
    expect(rail.classList.contains('wl-lit')).toBe(false);
    expect(rail.classList.contains('wl-over')).toBe(true);
    expect(rail.querySelector('.wl-preview')).toBeNull();
    window.dispatchEvent(pointer('pointerup', 920, 300));
    expect(seen.dropped).toEqual([expect.objectContaining({ outside: true })]);
  });

  it('opens nothing on the release after Escape put the card back, however late it comes', () => {
    vi.useFakeTimers();
    made = board();
    const { item, lanes, under } = made;
    item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60));
    under.el = lanes.progress.querySelector('ol');
    window.dispatchEvent(pointer('pointermove', 100, 80));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    vi.advanceTimersByTime(600);
    window.dispatchEvent(pointer('pointerup', 100, 80));
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    item('FLT-527').querySelector('a')?.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
  });

  it('swallows the click a drag ends with, so the title link opens nothing', () => {
    made = board();
    const { item, lanes, under } = made;
    item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60));
    under.el = lanes.progress.querySelector('ol');
    window.dispatchEvent(pointer('pointermove', 400, 200));
    window.dispatchEvent(pointer('pointerup', 400, 200));
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    item('FLT-527').querySelector('a')?.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
  });

  it('hides the card from its own lane while it previews lower there, and drops it at the slot counted without it', () => {
    made = board();
    const { item, lanes, under, seen, todo } = made;
    item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60));
    under.el = lanes.todo.querySelector('ol');
    // Below the middle of FLT-501: past it.
    window.dispatchEvent(pointer('pointermove', 100, 200));
    expect(item('FLT-527').hidden).toBe(true);
    expect(lanes.todo.querySelector('ol')?.lastElementChild?.classList.contains('wl-preview')).toBe(
      true,
    );
    window.dispatchEvent(pointer('pointerup', 100, 200));
    expect(seen.dropped[0]).toMatchObject({
      to: todo,
      index: 1,
      within: true,
      previousIndex: 0,
      outside: false,
    });
    expect(item('FLT-527').hidden).toBe(false);
  });

  it('offers no slot in a lane the workflow refuses, and puts the card back on a release there', () => {
    made = board();
    const { item, lanes, under, seen, refuse, progress } = made;
    refuse.add(progress.id);
    item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60));
    under.el = lanes.progress.querySelector('ol');
    window.dispatchEvent(pointer('pointermove', 400, 60));
    expect(lanes.progress.classList.contains('wl-lit')).toBe(false);
    expect(lanes.progress.classList.contains('wl-over')).toBe(true);
    expect(lanes.progress.querySelector('.wl-preview')).toBeNull();
    expect(document.documentElement.classList.contains('wl-nope')).toBe(true);
    window.dispatchEvent(pointer('pointerup', 400, 60));
    expect(seen.dropped).toEqual([expect.objectContaining({ outside: true })]);
    expect(seen.landed).toBe(1);
    expect(document.documentElement.classList.contains('wl-nope')).toBe(false);
  });

  it('puts the card back and writes nothing on Escape, a release outside every lane, a pointer cancel and a lost window', () => {
    made = board();
    const { item, lanes, under, seen } = made;
    const lift = () => {
      item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60));
      under.el = lanes.progress.querySelector('ol');
      window.dispatchEvent(pointer('pointermove', 400, 60));
      expect(lanes.progress.querySelector('.wl-preview')).not.toBeNull();
    };
    lift();
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    window.dispatchEvent(escape);
    expect(escape.defaultPrevented).toBe(true);
    lift();
    under.el = document.body;
    window.dispatchEvent(pointer('pointermove', 900, 5));
    window.dispatchEvent(pointer('pointerup', 900, 5));
    lift();
    window.dispatchEvent(pointer('pointercancel', 400, 60));
    lift();
    window.dispatchEvent(new Event('blur'));
    expect(seen.dropped).toHaveLength(4);
    expect(seen.dropped.every((drop) => drop.outside)).toBe(true);
    expect(seen.landed).toBe(4);
    expect(document.querySelector('.wl-lifted, .wl-preview, .wl-ghost')).toBeNull();
    expect(item('FLT-527').hidden).toBe(false);
  });

  it('picks a card up by touch only after a 250 ms hold, and lets the page scroll when the finger moves first', () => {
    vi.useFakeTimers();
    made = board();
    const { item, seen } = made;
    item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60, 'touch'));
    window.dispatchEvent(pointer('pointermove', 100, 90, 'touch'));
    // The browser took the gesture for a scroll.
    window.dispatchEvent(pointer('pointercancel', 100, 90, 'touch'));
    vi.advanceTimersByTime(300);
    expect(seen.lifted).toEqual([]);
    item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60, 'touch'));
    vi.advanceTimersByTime(200);
    expect(seen.lifted).toEqual([]);
    // During the hold a swipe still scrolls the page.
    const swipe = new Event('touchmove', { cancelable: true });
    window.dispatchEvent(swipe);
    expect(swipe.defaultPrevented).toBe(false);
    const early = new Event('touchmove', { cancelable: true });
    vi.advanceTimersByTime(60);
    expect(seen.lifted).toEqual(['FLT-527']);
    // Lifted, the finger moves the card, not the page.
    window.dispatchEvent(early);
    expect(early.defaultPrevented).toBe(true);
    window.dispatchEvent(pointer('pointerup', 100, 60, 'touch'));
    vi.runOnlyPendingTimers();
  });

  it('cleans up a running drag when the page goes', () => {
    made = board();
    made.item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60));
    window.dispatchEvent(pointer('pointermove', 140, 90));
    made.drag.destroy();
    expect(document.querySelector('.wl-lifted, .wl-ghost')).toBeNull();
    expect(document.documentElement.classList.contains('wl-dragging')).toBe(false);
  });

  describe('a card held past the board’s side: push first, then land (the owner’s choice C, 2026-12-24)', () => {
    /** The board's two lanes beside a strip that reaches past itself (`data-reach`, x 240 to 880, level with y 0 to 600) inside a page root that starts at 240 (a sidebar left of it), `room` px of the strip out of sight, and the folded Done rail (a lane for In progress here) past its end at 900. jsdom scrolls nothing, so the strip's scroll is kept here, within its room. */
    function reaching(scrolled = 0, room = 300) {
      if (!vi.isFakeTimers()) vi.useFakeTimers({ shouldClearNativeTimers: true });
      made = board();
      const { root, progress, under } = made;
      root.getBoundingClientRect = () => box(0, 240, 700, 784);
      const strip = document.createElement('div');
      strip.setAttribute('data-reach', '');
      strip.getBoundingClientRect = () => box(0, 240, 600, 640);
      let left = scrolled;
      Object.defineProperties(strip, {
        scrollLeft: {
          get: () => left,
          set: (to: number) => (left = Math.max(0, Math.min(room, to))),
        },
        scrollWidth: { get: () => 640 + Math.ceil(room) },
        clientWidth: { get: () => 640 },
      });
      const rail = document.createElement('div');
      rail.setAttribute('data-lane', '');
      rail.innerHTML = `<ul data-zone="${progress.id}" data-sorting="off"></ul><button type="button" data-lane-focus>Show the Done column</button>`;
      root.prepend(strip);
      root.append(rail);
      const lift = (x: number, y: number, on: Element | null) => {
        made.item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60));
        window.dispatchEvent(pointer('pointermove', 400, 50));
        under.el = on;
        window.dispatchEvent(pointer('pointermove', x, y));
      };
      return { ...made, strip, rail, lift, button: rail.querySelector('button') as HTMLElement };
    }

    it('keeps the rail quiet while the strip can still move towards it: no light, no slot, and a release there puts the card back', async () => {
      const { strip, rail, lift, button, seen } = reaching();
      lift(926, 300, button);
      expect(rail.classList.contains('wl-lit')).toBe(false);
      expect(rail.querySelector('.wl-preview')).toBeNull();
      // The overshoot of the flow scan (2026-12-18): carried onto the rail's middle from the board's start, held 0.6 s, let go.
      await vi.advanceTimersByTimeAsync(600);
      expect(strip.scrollLeft).toBeGreaterThan(0);
      expect(strip.scrollLeft).toBeLessThan(300);
      expect(rail.classList.contains('wl-lit')).toBe(false);
      window.dispatchEvent(pointer('pointerup', 926, 300));
      expect(seen.dropped).toEqual([expect.objectContaining({ outside: true })]);
    });

    it('lights the rail once the push has brought the strip to its end, and takes the card there', async () => {
      const { strip, rail, lift, button, seen, progress } = reaching();
      lift(926, 300, button);
      await vi.advanceTimersByTimeAsync(3000);
      expect(strip.scrollLeft).toBe(300);
      expect(rail.classList.contains('wl-lit')).toBe(true);
      expect(rail.querySelector('.wl-preview')).not.toBeNull();
      window.dispatchEvent(pointer('pointerup', 926, 300));
      expect(seen.dropped).toEqual([
        expect.objectContaining({ to: progress, outside: false, within: false }),
      ]);
    });

    it('lights the rail at once on a board that does not scroll, and on one that stopped half a pixel short of its end', () => {
      for (const [scrolled, room] of [
        [0, 0],
        // The strip stopped half a pixel short of its rounded widths.
        [299.5, 299.5],
      ]) {
        const { rail, lift, button, seen } = reaching(scrolled, room);
        lift(926, 300, button);
        expect(rail.classList.contains('wl-lit')).toBe(true);
        window.dispatchEvent(pointer('pointerup', 926, 300));
        expect(seen.dropped).toEqual([expect.objectContaining({ outside: false })]);
        made.drag.destroy();
        made.root.remove();
      }
    });

    it('keeps the rail quiet a pixel and a half short of the strip’s end: less than a pixel is the end, no more', () => {
      const { strip, rail, lift, button } = reaching(298.5, 300);
      expect(strip.scrollWidth - strip.clientWidth - strip.scrollLeft).toBe(1.5);
      lift(926, 300, button);
      expect(rail.classList.contains('wl-lit')).toBe(false);
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });

    it('lights a lane left of the strip at once, the strip scrolled: only the strip’s right end holds one (the folded Done rail)', () => {
      const { root, rail, lift, button, seen, progress } = reaching(200);
      root.getBoundingClientRect = () => box(0, 100, 700, 924);
      lift(150, 300, button);
      expect(rail.classList.contains('wl-lit')).toBe(true);
      window.dispatchEvent(pointer('pointerup', 150, 300));
      expect(seen.dropped).toEqual([expect.objectContaining({ to: progress, outside: false })]);
    });

    it('lights a lane over a scroller of its own (the open Done column) at once, the strip still able to move', () => {
      const { root, lift, seen, progress } = reaching();
      const panel = document.createElement('section');
      panel.style.overflowY = 'auto';
      panel.innerHTML = `<div data-lane><ol data-zone="${progress.id}" data-sorting="off"></ol></div>`;
      root.append(panel);
      const zone = panel.querySelector('ol') as HTMLElement;
      Object.assign(document, { elementsFromPoint: () => [zone] });
      try {
        lift(1000, 300, zone);
        expect(zone.parentElement?.classList.contains('wl-lit')).toBe(true);
        window.dispatchEvent(pointer('pointerup', 1000, 300));
        expect(seen.dropped).toEqual([expect.objectContaining({ to: progress, outside: false })]);
      } finally {
        delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
      }
    });

    it('scrolls nothing left of the page’s root (the sidebar), however long the pointer stays there', async () => {
      const { strip, lift, seen } = reaching(200);
      lift(100, 300, null);
      await vi.advanceTimersByTimeAsync(1000);
      expect(strip.scrollLeft).toBe(200);
      window.dispatchEvent(pointer('pointerup', 100, 300));
      expect(seen.dropped).toEqual([expect.objectContaining({ outside: true })]);
    });
  });

  describe('the backlog’s lifted row (its options: the line, the narrow copy; kept in the window)', () => {
    /** The board's two lanes with the backlog's options: the line, the words, narrowing over In progress's column. The line takes no room, so the items' boxes leave it out. */
    function backlog(extra: Partial<BoardDragHooks> = {}) {
      made = board();
      made.drag.destroy();
      const drag = new BoardDrag(made.root, {
        ...made.hooks,
        says: () => 'Lands somewhere',
        line: true,
        kept: true,
        narrow: '.progress',
        rest: 0,
        ...extra,
      });
      return { ...made, drag };
    }
    let current: BoardDrag | null = null;
    afterEach(() => current?.destroy());

    it('draws the slot as a line that takes no room: the ghost stays where it was, and the drop names the line’s neighbours', () => {
      const { item, lanes, under, seen, progress, drag } = backlog();
      current = drag;
      item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60));
      window.dispatchEvent(pointer('pointermove', 400, 50));
      under.el = lanes.progress.querySelector('ol');
      window.dispatchEvent(pointer('pointermove', 400, 60));
      const mark = lanes.progress.querySelector('li.wl-preview') as HTMLElement;
      expect(mark.classList.contains('wl-line')).toBe(true);
      // No copy of the row: only its words.
      expect([...mark.children].map((each) => each.className)).toEqual(['wl-lands']);
      expect(mark.nextElementSibling).toBe(item('FLT-509'));
      expect(mark.style.top).toBe('0px');
      // The row's own place keeps its ghost, in its own list too.
      expect(item('FLT-527').hidden).toBe(false);
      under.el = lanes.todo.querySelector('ol');
      window.dispatchEvent(pointer('pointermove', 100, 240));
      expect(item('FLT-527').hidden).toBe(false);
      expect(lanes.todo.querySelector('li.wl-line')?.previousElementSibling).toBe(item('FLT-501'));
      under.el = lanes.progress.querySelector('ol');
      window.dispatchEvent(pointer('pointermove', 400, 60));
      window.dispatchEvent(pointer('pointerup', 400, 60));
      expect(seen.dropped).toEqual([
        expect.objectContaining({ to: progress, index: 0, within: false, below: 'FLT-509' }),
      ]);
      expect(document.querySelector('.wl-lifted, .wl-preview, .wl-ghost')).toBeNull();
    });

    it('measures the drop’s rows from their carrier, which slides itself: a row that moved only with it does not slide again', () => {
      const flight = {} as Animation;
      const slid = new Map<string, Keyframe[]>();
      const was = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');
      Object.defineProperty(Element.prototype, 'animate', {
        configurable: true,
        value(this: HTMLElement, frames: Keyframe[]) {
          if (this.classList.contains('wl-lifted')) return flight;
          if (this.dataset['key']) slid.set(this.dataset['key'], frames);
          return { cancel: () => undefined } as unknown as Animation;
        },
      });
      try {
        const { item, lanes, under, drag } = backlog({
          reduced: () => false,
          carrier: '.progress',
          // The row joins In progress, and In progress (its carrier) stands 90 px lower, as a group under one that grew does.
          dropped: () => {
            lanes.progress.querySelector('ol')?.prepend(item('FLT-527'));
            lanes.progress.getBoundingClientRect = () => box(90, 320, 600);
          },
        });
        current = drag;
        item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60));
        under.el = lanes.progress.querySelector('ol');
        window.dispatchEvent(pointer('pointermove', 400, 50));
        window.dispatchEvent(pointer('pointerup', 400, 50));
        flight.onfinish?.call(flight, {} as AnimationPlaybackEvent);
        // FLT-509 went 90 px down, all of it with its carrier: no slide of its own.
        expect(slid.has('FLT-509')).toBe(false);
        // FLT-501 has no carrier: it slides up from where it stood.
        expect(slid.get('FLT-501')).toEqual([
          { transform: 'translate(0px, 90px)' },
          { transform: 'none' },
        ]);
      } finally {
        if (was) Object.defineProperty(Element.prototype, 'animate', was);
        else delete (Element.prototype as { animate?: unknown }).animate;
      }
    });

    it('fades the line’s "Lands here" while the copy stands over any of it, and shows it whole once clear', () => {
      const { item, lanes, under, drag } = backlog({ narrow: '.nowhere' });
      current = drag;
      item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60));
      window.dispatchEvent(pointer('pointermove', 400, 50));
      under.el = lanes.progress.querySelector('ol');
      window.dispatchEvent(pointer('pointermove', 400, 60));
      const mark = lanes.progress.querySelector('li.wl-line') as HTMLElement;
      (mark.querySelector('.wl-lands') as HTMLElement).getBoundingClientRect = () =>
        box(50, 500, 20, 70);
      const copy = document.querySelector('.wl-lifted') as HTMLElement;
      // Its right edge over the words' first pixels.
      copy.getBoundingClientRect = () => box(40, 201, 80, 300);
      window.dispatchEvent(pointer('pointermove', 401, 60));
      expect(mark.classList.contains('wl-under')).toBe(true);
      copy.getBoundingClientRect = () => box(40, 100, 80, 300);
      window.dispatchEvent(pointer('pointermove', 402, 60));
      expect(mark.classList.contains('wl-under')).toBe(false);
    });

    it('keeps the copy and its words inside the window, at 8 px from each edge', () => {
      expect(keptIn(1020, 760, 100, 20, 300, 50, 32)).toEqual({
        left: innerWidth - 300 - 8,
        top: innerHeight - 50 - 32 - 8,
      });
      expect(keptIn(2, 2, 100, 20, 300, 50, 32)).toEqual({ left: 8, top: 8 });
      expect(keptIn(400, 300, 100, 20, 300, 50, 32)).toEqual({ left: 300, top: 280 });
      const { item, drag } = backlog({ narrow: '.nowhere' });
      current = drag;
      item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60));
      window.dispatchEvent(pointer('pointermove', innerWidth - 2, 70));
      const copy = document.querySelector('.wl-lifted') as HTMLElement;
      expect(copy.style.left).toBe(`${innerWidth - 300 - 8}px`);
    });

    it('narrows over the part’s column to a copy of the key and title, held by its start, and widens back', () => {
      const { item, drag } = backlog();
      current = drag;
      item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60));
      window.dispatchEvent(pointer('pointermove', 110, 70));
      const [wide, thin] = [...document.querySelectorAll<HTMLElement>('.wl-lifted')];
      expect(thin?.classList.contains('wl-thin')).toBe(true);
      expect(thin?.style.width).toBe(`${DRAG_NARROW}px`);
      expect(wide?.querySelector('.wl-says')).not.toBeNull();
      // Past In progress's left edge (320): narrowed, the words go with the narrow copy.
      window.dispatchEvent(pointer('pointermove', 420, 70));
      expect(wide?.classList.contains('wl-narrowed')).toBe(true);
      expect(thin?.classList.contains('wl-narrowed')).toBe(true);
      expect(thin?.querySelector('.wl-says')).not.toBeNull();
      // 16 px of it left of the pointer, as the prototype holds it.
      expect(thin?.style.left).toBe('404px');
      window.dispatchEvent(pointer('pointermove', 200, 70));
      expect(thin?.classList.contains('wl-narrowed')).toBe(false);
      expect(wide?.querySelector('.wl-says')).not.toBeNull();
      expect(wide?.style.left).toBe('100px');
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(document.querySelectorAll('.wl-lifted')).toHaveLength(0);
    });

    it('never moves the copy shown against the pointer as it crosses into the narrowing part and back: no glide, each copy at its own place', () => {
      const glides: Keyframe[][] = [];
      const was = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');
      Object.defineProperty(Element.prototype, 'animate', {
        configurable: true,
        value(this: HTMLElement, frames: Keyframe[]) {
          if (this.classList.contains('wl-lifted')) glides.push(frames);
          return { cancel: () => undefined } as unknown as Animation;
        },
      });
      try {
        const { item, drag } = backlog({ reduced: () => false });
        current = drag;
        item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60));
        window.dispatchEvent(pointer('pointermove', 110, 70));
        const [wide, thin] = [...document.querySelectorAll<HTMLElement>('.wl-lifted')];
        const shown = () =>
          parseFloat(
            ((thin?.classList.contains('wl-narrowed') ? thin : wide) as HTMLElement).style.left,
          );
        // In past In progress's left edge (320), then out again, 5 px a move.
        const lefts = (from: number, to: number) => {
          const seen: number[] = [];
          for (let x = from; from < to ? x <= to : x >= to; x += from < to ? 5 : -5) {
            window.dispatchEvent(pointer('pointermove', x, 70));
            seen.push(shown());
          }
          return seen;
        };
        const inward = lefts(290, 350);
        expect(thin?.classList.contains('wl-narrowed')).toBe(true);
        expect(inward.every((left, i) => i === 0 || left >= (inward[i - 1] as number))).toBe(true);
        const outward = lefts(350, 290);
        expect(thin?.classList.contains('wl-narrowed')).toBe(false);
        expect(outward.every((left, i) => i === 0 || left <= (outward[i - 1] as number))).toBe(
          true,
        );
        // Neither copy is slid from the other's place: only their opacity changes (the page's CSS).
        expect(glides.filter((frames) => frames.some((frame) => 'translate' in frame))).toEqual([]);
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      } finally {
        if (was) Object.defineProperty(Element.prototype, 'animate', was);
        else delete (Element.prototype as { animate?: unknown }).animate;
      }
    });

    it('scrolls a list at once in its edge band and lights the lane under the pointer, as before the board’s push past its strip (no `data-reach`)', async () => {
      vi.useFakeTimers({ shouldClearNativeTimers: true });
      const { item, lanes, under, drag } = backlog();
      current = drag;
      const list = lanes.progress;
      list.style.overflowY = 'auto';
      let top = 0;
      Object.defineProperties(list, {
        scrollTop: { get: () => top, set: (to: number) => (top = Math.max(0, Math.min(600, to))) },
        scrollHeight: { get: () => 1200 },
        clientHeight: { get: () => 600 },
      });
      const zone = list.querySelector('ol') as HTMLElement;
      Object.assign(document, { elementsFromPoint: () => [zone] });
      try {
        item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60));
        window.dispatchEvent(pointer('pointermove', 400, 50));
        under.el = zone;
        // 4 px from the list's foot (600): its band, the window's middle.
        window.dispatchEvent(pointer('pointermove', 400, 596));
        expect(list.classList.contains('wl-lit')).toBe(true);
        await vi.advanceTimersByTimeAsync(100);
        expect(top).toBeGreaterThan(0);
        expect(list.classList.contains('wl-lit')).toBe(true);
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      } finally {
        delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
      }
    });

    it('asks nothing of the page about a push past the strip on a drag with no strip that reaches (`data-reach`): the backlog pays nothing for the board’s rail', () => {
      const { item, lanes, under, drag } = backlog();
      current = drag;
      const asked = vi.fn(() => [] as Element[]);
      Object.assign(document, { elementsFromPoint: asked });
      try {
        item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60));
        window.dispatchEvent(pointer('pointermove', 400, 50));
        under.el = lanes.progress.querySelector('ol');
        window.dispatchEvent(pointer('pointermove', 400, 60));
        expect(lanes.progress.classList.contains('wl-lit')).toBe(true);
        expect(asked).not.toHaveBeenCalled();
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      } finally {
        delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
      }
    });

    it('finds the slot, the light and the words again every frame, under a pointer that does not move', async () => {
      vi.useFakeTimers({ shouldClearNativeTimers: true });
      const { item, lanes, under, drag } = backlog();
      current = drag;
      item('FLT-527').dispatchEvent(pointer('pointerdown', 100, 60));
      window.dispatchEvent(pointer('pointermove', 400, 50));
      under.el = lanes.progress.querySelector('ol');
      window.dispatchEvent(pointer('pointermove', 400, 60));
      expect(lanes.progress.classList.contains('wl-lit')).toBe(true);
      // What lies under the still pointer changed (a group read back, rows arriving).
      under.el = lanes.todo.querySelector('ol');
      await vi.advanceTimersByTimeAsync(50);
      expect(lanes.progress.classList.contains('wl-lit')).toBe(false);
      expect(lanes.todo.classList.contains('wl-lit')).toBe(true);
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
  });
});
