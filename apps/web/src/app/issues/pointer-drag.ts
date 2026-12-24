/** What a drag lifts: a card of the board, a row of the backlog. */
export interface Draggable {
  key: string;
  title: string;
}

/** An item let go on a lane (a board column or done section, a backlog list): at `index` of the target's items counted without the item itself, whether it came from that lane, its index there, and whether it was let go outside every lane or put back (Escape, a pointer cancel, a refused lane, the window losing focus): then nothing moves, and `to` is the lane it came from. */
export interface DragDrop<T extends Draggable, Z> {
  card: T;
  to: Z;
  index: number;
  within: boolean;
  previousIndex: number;
  outside: boolean;
  /** The keys of the items before and after the preview at release (none at an end), so a page whose lists change during the flight still places the drop where it showed. */
  above?: string | undefined;
  below?: string | undefined;
  /** Let go on a part that takes the item without a slot (`[data-drop-whole]`: the grouped backlog's group heads, a closed or empty group): `index` is -1 and the page keeps the item's place. */
  whole?: boolean;
}

/** Where a lifted item would land: a whole part (`[data-drop-whole]`), or between the keys above and below its preview. */
export interface DropAt {
  whole: boolean;
  above?: string | undefined;
  below?: string | undefined;
}

/** What a page tells the drag and hears from it. */
export interface DragHooks<T extends Draggable, Z> {
  /** The item a `li[data-key]` shows, or undefined. */
  card(key: string): T | undefined;
  /** The lane a `[data-zone]` stands for (a status, a list). */
  status(id: string): Z | undefined;
  /** Whether `to` takes the item (its own lane must always take it back). */
  accepts(card: T, to: Z): boolean;
  /** Whether a pick-up may start now: the person may move cards, the window is wide enough, no move panel is open. */
  enabled(): boolean;
  /** Reduced motion: no scale, tilt or flights; everything is placed at once. */
  reduced(): boolean;
  lifted(card: T): void;
  dropped(drop: DragDrop<T, Z>): void;
  landed(): void;
  /** Renders the page now, so the card stands in its new place before the flying copy is taken away. */
  render(): void;
  /** The resting tilt in degrees (the board's 1.5 when absent). */
  tilt?: number;
  /** The element around an item's handle button (`app-board-handle` when absent): focus goes back to it when it had it. */
  handle?: string;
  /** What the drop would do, said under the lifted copy ("Joins Depot handover, above DSP-256"); null says nothing. Absent, the copy carries no words. */
  says?(card: T, to: Z, at: DropAt): string | null;
  /** The slot drawn as a line that takes no room (epics design, the insertion line) instead of a live preview that makes room: the item's place stays as its ghost and nothing under the pointer moves during the flight; on the drop the rows slide to their places. Absent, the live preview, as the board has it. */
  line?: boolean;
  /** Over the column of the part matching this selector (the backlog's sprints pane) the copy narrows to its key and title, `DRAG_NARROW` px, cross-fading into a narrow copy held by its start; absent, it never narrows. */
  narrow?: string;
  /** The copy and its words never pass the window's edges (`keptIn`); absent, the copy follows the pointer wherever it goes, as the board's does. */
  kept?: boolean;
  /** The ms the pointer rests in an edge band before it scrolls (`DRAG_MOTION.rest` when absent; the backlog's 0 starts at once, as its design asks). */
  rest?: number;
  /** An element (matching this selector) that slides itself when what stands above it changes height (the backlog's groups, `BacklogGroup`, for `DRAG_MOTION.room` on `--curve-move`): the drop's rows inside one slide only by what changed within it, measured from it and on its curve, so its own slide and theirs neither add up nor pull apart. */
  carrier?: string;
}

/** The narrowed copy's width (epics design: the ghost narrows to the row's key and title over the sprints pane), and the most of it left of the pointer: the prototype's 16 px, so the narrow copy and its words stand over the sprint it is about to join, the pointer on its start. */
export const DRAG_NARROW = 340;
const NARROW_GRIP = 16;
/** The copy (and its words under it) keeps this far inside the window's edges. */
const KEEP_IN = 8;
/** The room the words take under the copy: their 6 px gap and 26 px pill. */
export const SAYS_ROOM = 32;

/** Where the copy of a `width` x `height` item stands with the pointer at (x, y) holding it at (gx, gy): there, but never past the window's edges (the words under it included). */
export function keptIn(
  x: number,
  y: number,
  gx: number,
  gy: number,
  width: number,
  height: number,
  below = 0,
): { left: number; top: number } {
  const within = (at: number, size: number, room: number) =>
    Math.max(KEEP_IN, Math.min(at, room - size - KEEP_IN));
  return {
    left: within(x - gx, width, innerWidth),
    top: within(y - gy, height + below, innerHeight),
  };
}

/** The README's motion table (d-beacon-signal): one place for every number the drag uses. */
export const DRAG_MOTION = {
  threshold: 5, // px a mouse travels before a press becomes a drag; less is a click
  hold: 250, // ms a touch rests before it picks a card up
  slop: 8, // px a touch may travel during the hold; more is a scroll
  tilt: 1.5, // degrees at rest; travel adds up to twice that
  settleTilt: 140, // ms of stillness before the tilt settles
  room: 180, // the other cards making room
  preview: 180, // the live preview growing in
  settle: 280, // the drop's flight into the slot
  back: 220, // the flight back to the ghost
  ring: 700, // the landed ring fading
  edge: 64, // px band at a scroller's edges (the strip, the Done column, the page) where it scrolls
  rest: 240, // ms the pointer rests in that band before it scrolls (the board's; the backlog starts at once)
  scroll: 840, // px a second at the very edge, less the farther from it
  scrollReduced: 240, // the same under reduced motion: a slow, readable pace
  ease: 'cubic-bezier(.2,0,0,1)',
  spring: 'cubic-bezier(.34,1.32,.64,1)',
} as const;

/** The slot the pointer at `y` asks for among a lane's cards (tops and heights as drawn, the dragged card left out), measured as if `hole` (the preview or the visible original, which pushes the cards below it down) were not there, so the slot never flickers between two answers. */
export function slotAt(
  items: readonly { top: number; height: number }[],
  hole: { top: number; height: number } | null,
  y: number,
): number {
  for (let i = 0; i < items.length; i++) {
    const item = items[i] as { top: number; height: number };
    const top = hole && item.top > hole.top ? item.top - hole.height : item.top;
    if (y < top + item.height / 2) return i;
  }
  return items.length;
}

/** The lifted card's travel tilt: it leans with the pointer's speed, at most twice the resting tilt either way. */
export function travelTilt(previous: number, dx: number, rest: number = DRAG_MOTION.tilt): number {
  return Math.max(-2 * rest, Math.min(2 * rest, previous * 0.6 + dx * 0.15 * rest));
}

/** How fast a scroller moves (px a second) with the pointer `depth` px into its edge band: nothing outside the band, faster the nearer the edge, never past `scroll` (`scrollReduced` under reduced motion). */
export function edgeSpeed(depth: number, reduced: boolean): number {
  if (depth <= 0) return 0;
  const most = reduced ? DRAG_MOTION.scrollReduced : DRAG_MOTION.scroll;
  return Math.round((most * Math.min(depth, DRAG_MOTION.edge)) / DRAG_MOTION.edge);
}

/** A scroller as the drag sees it: its visible box in the window and how far it is scrolled of how far it can go. */
export interface ScrollBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
  scrollLeft: number;
  scrollTop: number;
  maxLeft: number;
  maxTop: number;
}

/** Which of `boxes` (innermost first, the page last) scrolls on each axis with the pointer at (x, y), and how fast (px a second, negative towards the start): the innermost one whose edge band holds the pointer and that can still go that way; none when the pointer is far from every edge or every such scroller is at its end. */
export function edgeScroll(
  boxes: readonly ScrollBox[],
  x: number,
  y: number,
  reduced: boolean,
): { x: { box: number; speed: number } | null; y: { box: number; speed: number } | null } {
  const band = DRAG_MOTION.edge;
  const inside = (b: ScrollBox) => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
  const axis = (horizontal: boolean) => {
    for (const [i, b] of boxes.entries()) {
      if (!inside(b)) continue;
      const [at, start, end, scrolled, max] = horizontal
        ? [x, b.left, b.right, b.scrollLeft, b.maxLeft]
        : [y, b.top, b.bottom, b.scrollTop, b.maxTop];
      // The nearer edge only: a box narrower than two bands never pulls both ways.
      const speed =
        at >= (start + end) / 2
          ? edgeSpeed(at - (end - band), reduced)
          : -edgeSpeed(start + band - at, reduced);
      if ((speed > 0 && scrolled < max) || (speed < 0 && scrolled > 0)) return { box: i, speed };
    }
    return null;
  };
  return { x: axis(true), y: axis(false) };
}

/** Whether a press travelled far enough to be a drag rather than a click. */
export const isDrag = (
  dx: number,
  dy: number,
  threshold: number = DRAG_MOTION.threshold,
): boolean => Math.hypot(dx, dy) >= threshold;

const LANDS = $localize`Lands here`;
const wasHere = (key: string) => $localize`${key}:key: was here. Escape puts it back.`;
/** The items that lift and count as slots: a `data-still` item (a done row, a row with nowhere to go) does neither. */
const ITEM = 'li[data-key]:not([data-still])';
/** What a pick-up never starts on: the controls of a card (its Move to button and its label chips, `data-lifts`, may start one), and fields. */
const NOT_ON = 'button:not(.handle, [data-lifts]), input, select, textarea, label, [role="menu"]';

type Phase = 'idle' | 'waiting' | 'pressed' | 'holding' | 'lifted' | 'settling';

interface Drag<T> {
  item: HTMLElement;
  card: T;
  from: HTMLElement;
  originIndex: number;
  clone: HTMLElement;
  previews: Map<'card' | 'row' | 'line', HTMLElement>;
  preview: HTMLElement | null;
  zone: HTMLElement | null;
  index: number;
  offX: number;
  offY: number;
  x: number;
  y: number;
  vt: number;
  px: number;
  idle: ReturnType<typeof setTimeout> | undefined;
  edgeSince: number;
  /** The last frame's time and the part of a pixel each axis has yet to scroll. */
  last: number;
  carry: { x: number; y: number };
  raf: number;
  /** What gets focus when the drag ends: the card's handle when it had focus, else its link (lifting makes the card inert, which drops focus). */
  focus: 'handle' | 'link';
  /** The zone whose `[data-drop-whole]` part is under the pointer: a drop there has no slot. */
  whole: HTMLElement | null;
  /** The words under the copy (`says`). */
  says: HTMLElement | null;
  width: number;
  height: number;
  /** The narrow copy (`narrow`), stacked with the copy and faded in over the part that narrows it, and whether it shows. */
  thin: HTMLElement | null;
  narrowed: boolean;
  /** Whether the root holds a scroller that reaches past itself (`data-reach`, the board's strip), read once at pick-up: without one (the backlog) no lane is part of a push (`pushes`). */
  reach: boolean;
}

/** Strips what makes a copy findable as a card or a duplicate: ids, keys, focus stops; it is hidden from assistive technology and takes no input. */
function quiet(copy: HTMLElement): HTMLElement {
  copy.removeAttribute('data-key');
  copy.removeAttribute('id');
  copy.removeAttribute('style');
  for (const each of copy.querySelectorAll('[id]')) each.removeAttribute('id');
  copy.setAttribute('aria-hidden', 'true');
  copy.inert = true;
  return copy;
}

/** The drag of the board and the backlog (design 2026-11-23, d-beacon-signal `board.html` and `backlog-new-issue.html`), on lanes (`[data-lane]`) that hold a zone (`[data-zone]`) of items (`li[data-key]`): written by hand on pointer events, because CDK's drag cannot keep the origin's ghost while the card previews in another lane, has no Escape that flies the card home, and moves its one placeholder instead of drawing a live preview. A card is picked up anywhere on it (a mouse past `threshold`, a touch after `hold` without moving); it lifts as a copy on the body that follows the pointer and leans with its speed; its place stays as a dashed ghost; the lane under the pointer lights in its status colour, and its live preview stands at the slot under the pointer with "Lands here" while the other cards slide out of the way (FLIP); a lane the workflow refuses (dimmed by the page from pick-up) lights nothing and takes nothing, nor does a lane the pointer pushes the strip over (the folded Done rail) until the strip stands at its end. On release the copy flies into the slot and settles with a small spring, and only then is the drop told to the page, which writes it through the store. Escape, a release outside every lane or on a refused one, a pointer cancel and the window losing focus fly the copy back to its ghost and tell the page nothing moved. A press during a reorder's slide, which reaches no card (its rows are pictures then), waits for the slide to end and, with the button still down, becomes the press of the card under the pointer then. The DOM the drag adds (the copy, the preview) is taken away before the page renders again; the page holds its reloads while a drag runs. */
export class PointerDrag<T extends Draggable, Z> {
  private phase: Phase = 'idle';
  private press: {
    item: HTMLElement;
    x: number;
    y: number;
    timer?: ReturnType<typeof setTimeout>;
  } | null = null;
  private drag: Drag<T> | null = null;
  /** The slide each card is making out of the preview's way, so the next one replaces it without asking the browser for its animations (which costs a style pass per card). */
  private readonly rooms = new WeakMap<Element, Animation>();
  private swallow = false;
  /** The pointer whose press waits for a slide to end (`waiting`). */
  private waitingFor: number | undefined;
  /** Escape put the card back while the button is still down: the click its release makes opens nothing. */
  private swallowUp = false;
  private readonly off: (() => void)[] = [];

  constructor(
    private readonly root: HTMLElement,
    private readonly hooks: DragHooks<T, Z>,
  ) {
    const on = <K extends keyof WindowEventMap>(
      target: Window | Document | HTMLElement,
      type: K,
      handler: (event: WindowEventMap[K]) => void,
      options: AddEventListenerOptions = {},
    ) => {
      target.addEventListener(type, handler as EventListener, options);
      this.off.push(() => target.removeEventListener(type, handler as EventListener, options));
    };
    on(root, 'pointerdown', (e) => this.down(e));
    // Until a reorder's slide has drawn its first frame, a press goes to the document's element whatever is under it.
    on(document, 'pointerdown', (e) => {
      if (e.target === document.documentElement) this.down(e);
    });
    // A link in an item would start the browser's own drag (and cancel the pointer): the item is the drag.
    on(root, 'dragstart', (e) => {
      if ((e.target as Element | null)?.closest?.(ITEM) && this.hooks.enabled()) e.preventDefault();
    });
    on(window, 'pointermove', (e) => this.move(e));
    on(window, 'pointerup', (e) => this.up(e));
    on(window, 'pointercancel', () => this.abandon());
    on(window, 'blur', () => this.abandon());
    // A scroll during the flight (the edge's own, a wheel, a trackpad) moves the lanes under a still pointer: the slot follows.
    on(
      window,
      'scroll',
      () => {
        if (this.phase === 'lifted' && this.drag) this.target(this.drag.x, this.drag.y);
      },
      { capture: true, passive: true },
    );
    on(window, 'keydown', (e) => this.key(e), { capture: true });
    on(document, 'click', (e) => this.click(e), { capture: true });
    on(document, 'contextmenu', (e) => {
      if (this.phase === 'holding' || this.phase === 'lifted') e.preventDefault();
    });
    // Once lifted by touch the page must not scroll under the finger (touch-action cannot change mid-gesture); during the hold a swipe still scrolls.
    on(
      window,
      'touchmove',
      (e) => {
        if (this.phase === 'lifted') e.preventDefault();
      },
      { passive: false },
    );
  }

  /** The state the board shows: `idle`, `waiting` (a press held through a reorder's slide), `pressed`, `holding` (a touch waiting), `lifted` or `settling`. */
  get state(): Phase {
    return this.phase;
  }

  /** Puts a running drag back (the page went away or opened something over it). */
  cancel(): void {
    if (this.phase === 'lifted') this.back();
    else this.reset();
  }

  destroy(): void {
    if (this.drag) this.finishBack(this.drag);
    this.reset();
    for (const off of this.off) off();
  }

  private down(e: PointerEvent): void {
    this.swallowUp = false;
    if (e.button !== 0 || this.phase !== 'idle' || !this.hooks.enabled()) return;
    const sliding = document.activeViewTransition;
    const target = e.target as Element | null;
    // A reorder's slide (withReorderMotion) shows its rows as pictures that take no press: it reaches their list (motion.css). Held until the slide has ended, it is the press of the card resting under it then.
    if (sliding?.types?.has('reorder') && !target?.closest?.('li[data-key]')) {
      const { clientX: x, clientY: y, pointerType } = e;
      this.phase = 'waiting';
      this.waitingFor = e.pointerId;
      void sliding.finished.then(() => {
        if (this.phase !== 'waiting') return;
        this.phase = 'idle';
        if (this.hooks.enabled()) this.begin(document.elementFromPoint(x, y), x, y, pointerType);
      });
      return;
    }
    this.begin(target, e.clientX, e.clientY, e.pointerType);
  }

  private begin(target: Element | null, x: number, y: number, pointerType: string): void {
    const item = target?.closest<HTMLElement>('li[data-key]');
    if (!item || !this.root.contains(item) || !item.closest('[data-zone]')) return;
    if (target?.closest(NOT_ON) || item.classList.contains('pending') || !item.matches(ITEM))
      return;
    this.press = { item, x, y };
    if (pointerType === 'touch' || pointerType === 'pen') {
      this.phase = 'holding';
      this.press.timer = setTimeout(() => {
        if (this.phase !== 'holding' || !this.press) return;
        navigator.vibrate?.(8);
        this.start(this.press.x, this.press.y);
      }, DRAG_MOTION.hold);
    } else this.phase = 'pressed';
  }

  private move(e: PointerEvent): void {
    const press = this.press;
    if (this.phase === 'holding' && press) {
      // A finger that travels during the hold is scrolling: no pick-up.
      if (isDrag(e.clientX - press.x, e.clientY - press.y, DRAG_MOTION.slop)) this.reset();
      return;
    }
    if (this.phase === 'pressed' && press) {
      if (!isDrag(e.clientX - press.x, e.clientY - press.y)) return;
      this.start(press.x, press.y);
    }
    if (this.phase === 'lifted') this.follow(e.clientX, e.clientY);
  }

  private up(e: PointerEvent): void {
    if (this.swallowUp) {
      this.swallowUp = false;
      this.swallow = true;
      setTimeout(() => (this.swallow = false));
    }
    if (this.phase === 'waiting' && e.pointerId !== this.waitingFor) return;
    if (this.phase === 'pressed' || this.phase === 'holding' || this.phase === 'waiting') {
      this.reset();
      return;
    }
    if (this.phase !== 'lifted') return;
    // The click the release makes (on the stretched title link) opens nothing.
    this.swallow = true;
    setTimeout(() => (this.swallow = false));
    const inside =
      e.clientX >= 0 && e.clientY >= 0 && e.clientX <= innerWidth && e.clientY <= innerHeight;
    if (!inside) return this.back();
    this.target(e.clientX, e.clientY);
    this.drop();
  }

  private abandon(): void {
    if (this.phase === 'holding') {
      // A touch that moved during the hold became a scroll: the browser took it.
      this.reset();
      return;
    }
    if (this.phase === 'lifted') this.back();
    else if (this.phase === 'pressed' || this.phase === 'waiting') this.reset();
  }

  private key(e: KeyboardEvent): void {
    if (e.key !== 'Escape' || (this.phase !== 'lifted' && this.phase !== 'settling')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (this.phase === 'lifted') {
      this.swallowUp = true;
      this.back();
    }
  }

  private click(e: MouseEvent): void {
    if (!this.swallow) return;
    e.preventDefault();
    e.stopPropagation();
    this.swallow = false;
  }

  private reset(): void {
    if (this.press?.timer) clearTimeout(this.press.timer);
    this.press = null;
    if (!this.drag) this.phase = 'idle';
  }

  private itemsIn(zone: Element, except?: Element | null): HTMLElement[] {
    return [...zone.children].filter(
      (each): each is HTMLElement =>
        each instanceof HTMLElement && each.matches(ITEM) && each !== except && !each.hidden,
    );
  }

  private start(x: number, y: number): void {
    const press = this.press;
    this.reset();
    if (!press) return;
    const item = press.item;
    const card = this.hooks.card(item.dataset['key'] ?? '');
    const from = item.closest<HTMLElement>('[data-zone]');
    if (!card || !from || !item.isConnected) return;
    const r = item.getBoundingClientRect();
    const clone = quiet(item.cloneNode(true) as HTMLElement);
    clone.classList.add('wl-lifted');
    // A row on its list's subgrid keeps the list's columns (with their names) on the body.
    const columns = getComputedStyle(item).gridTemplateColumns;
    if (columns?.startsWith('subgrid'))
      clone.style.gridTemplateColumns = getComputedStyle(from).gridTemplateColumns;
    // What the list's container queries hid (a narrow card's priority and size) stays hidden on the body, outside that container.
    const parts = item.querySelectorAll('*');
    clone.querySelectorAll<HTMLElement>('*').forEach((each, i) => {
      if (parts[i] && getComputedStyle(parts[i]).display === 'none') each.style.display = 'none';
    });
    const offX = x - r.left;
    const offY = y - r.top;
    Object.assign(clone.style, {
      left: `${r.left}px`,
      top: `${r.top}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
      transformOrigin: `${offX}px ${offY}px`,
    });
    const thin = this.hooks.narrow ? this.thinOf(item, clone, offX, offY) : null;
    let says: HTMLElement | null = null;
    if (this.hooks.says) {
      says = document.createElement('span');
      says.className = 'wl-says';
      for (const attr of item.getAttributeNames().filter((name) => name.startsWith('_ngcontent')))
        says.setAttribute(attr, '');
      clone.append(says);
    }
    document.body.appendChild(clone);
    if (thin) document.body.appendChild(thin);
    item.classList.add('wl-ghost');
    item.dataset['ghost'] = wasHere(card.key);
    const focus =
      document.activeElement?.closest(this.hooks.handle ?? 'app-board-handle') &&
      item.contains(document.activeElement)
        ? 'handle'
        : 'link';
    item.inert = true;
    this.drag = {
      focus,
      item,
      card,
      from,
      originIndex: this.itemsIn(from).indexOf(item),
      clone,
      previews: new Map(),
      preview: null,
      zone: from,
      index: this.itemsIn(from).indexOf(item),
      offX,
      offY,
      x,
      y,
      vt: 0,
      px: x,
      idle: undefined,
      edgeSince: 0,
      last: 0,
      carry: { x: 0, y: 0 },
      raf: 0,
      whole: null,
      says,
      width: r.width,
      height: r.height,
      thin,
      narrowed: false,
      reach: !!this.root.querySelector('[data-reach]'),
    };
    this.phase = 'lifted';
    document.documentElement.classList.add('wl-dragging');
    // The lane it came from, for a page that lights its own lane otherwise than the others.
    from.closest('[data-lane]')?.classList.add('wl-from');
    if (this.hooks.reduced()) [clone, thin].forEach((each) => each?.classList.add('up'));
    else requestAnimationFrame(() => [clone, thin].forEach((each) => each?.classList.add('up')));
    this.hooks.lifted(card);
    this.drag.raf = requestAnimationFrame((t) => this.autoscroll(t));
  }

  private follow(x: number, y: number): void {
    const s = this.drag;
    if (!s) return;
    s.x = x;
    s.y = y;
    this.stand(s);
    if (!this.hooks.reduced()) {
      const rest = this.hooks.tilt ?? DRAG_MOTION.tilt;
      s.vt = travelTilt(s.vt, x - s.px, rest);
      s.px = x;
      for (const copy of [s.clone, s.thin])
        copy?.style.setProperty('--wl-tilt', `${(-rest + s.vt).toFixed(2)}deg`);
      clearTimeout(s.idle);
      s.idle = setTimeout(() => {
        s.vt = 0;
        for (const copy of [s.clone, s.thin]) copy?.style.removeProperty('--wl-tilt');
      }, DRAG_MOTION.settleTilt);
    }
    this.target(x, y);
  }

  /** Puts the copy under the pointer, kept inside the window; over the part that narrows it (`narrow`), the narrow copy shows instead, held by its start. Turning narrow or wide, each copy stands at its own place at once (neither glides, so the one shown never runs against the pointer) and only their opacity cross-fades (the page's CSS); the words go to the incoming copy at once. */
  private stand(s: Drag<T>): void {
    // Anywhere over the part's column, so the copy does not turn wide in a gap between its cards.
    const part = s.thin && this.hooks.narrow ? this.root.querySelector(this.hooks.narrow) : null;
    const narrowed = !!part && s.x >= part.getBoundingClientRect().left;
    const below = s.says ? SAYS_ROOM : 0;
    const wide = this.hooks.kept
      ? keptIn(s.x, s.y, s.offX, s.offY, s.width, s.height, below)
      : { left: s.x - s.offX, top: s.y - s.offY };
    const thin = keptIn(
      s.x,
      s.y,
      Math.min(s.offX, NARROW_GRIP),
      s.offY,
      DRAG_NARROW,
      s.height,
      below,
    );
    const places: [HTMLElement, { left: number; top: number }][] = [[s.clone, wide]];
    if (s.thin) places.push([s.thin, thin]);
    if (narrowed !== s.narrowed) {
      s.narrowed = narrowed;
      if (s.says) (narrowed ? s.thin : s.clone)?.append(s.says);
      for (const [copy] of places) copy.classList.toggle('wl-narrowed', narrowed);
    }
    for (const [copy, at] of places) {
      copy.style.left = `${at.left}px`;
      copy.style.top = `${at.top}px`;
    }
  }

  /** The narrow copy: the item's key and title, `DRAG_NARROW` px wide; what stands past the title (its labels and tags, priority, size, face) is not drawn. */
  private thinOf(item: HTMLElement, clone: HTMLElement, offX: number, offY: number): HTMLElement {
    const thin = clone.cloneNode(true) as HTMLElement;
    thin.classList.add('wl-thin');
    // The list's columns with their names: the first four (lead, type, key, title) and the edge stay, the title taking what is left; the ones past it close up into one line.
    const tokens = clone.style.gridTemplateColumns.match(/\[[^\]]*\]|[^\s[\]]+/g) ?? [];
    const sizes = tokens.filter((token) => !token.startsWith('['));
    if (sizes.length > 4) {
      const kept: string[] = [];
      let names: string[] = [];
      let n = 0;
      for (const token of tokens) {
        if (token.startsWith('[')) {
          names.push(token.slice(1, -1));
          continue;
        }
        if (++n > 4 && n < sizes.length) continue;
        if (names.length) kept.push(`[${names.join(' ')}]`);
        names = [];
        kept.push(n === 4 ? 'minmax(0, 1fr)' : token);
      }
      if (names.length) kept.push(`[${names.join(' ')}]`);
      thin.style.gridTemplateColumns = kept.join(' ');
    }
    const start = item.getBoundingClientRect().left;
    const end =
      sizes.slice(0, 4).reduce((sum, size) => sum + (parseFloat(size) || 0), 0) +
      3 * (parseFloat(getComputedStyle(item).columnGap) || 0);
    const parts = item.querySelectorAll('*');
    thin.querySelectorAll<HTMLElement>('*').forEach((each, i) => {
      const part = parts[i];
      if (part && part.getBoundingClientRect().left - start >= end - 1) each.style.display = 'none';
    });
    for (const each of thin.querySelectorAll<HTMLElement>('.title ~ *'))
      each.style.display = 'none';
    Object.assign(thin.style, {
      width: `${DRAG_NARROW}px`,
      transformOrigin: `${Math.min(offX, NARROW_GRIP)}px ${offY}px`,
    });
    return thin;
  }

  /** The lane under the pointer: lit in its colour and given the preview at its slot, or (refused, or no lane) nothing. */
  private target(x: number, y: number): void {
    const s = this.drag;
    if (!s) return;
    const under = document.elementFromPoint?.(x, y) ?? null;
    const near = under?.closest<HTMLElement>('[data-lane]') ?? this.nearestLane(under, y);
    // A lane the pointer pushes the strip over (the folded Done rail) is part of the push until the strip stands at its end.
    const lane = near && this.pushes(x, y) ? null : near;
    const zone =
      lane && this.root.contains(lane) ? lane.querySelector<HTMLElement>('[data-zone]') : null;
    const status = zone ? this.hooks.status(zone.dataset['zone'] ?? '') : undefined;
    const refused = status !== undefined && !this.hooks.accepts(s.card, status);
    // A part that takes the item without a slot; on the item's own lane it takes nothing (the item is already there).
    const whole = !!zone && !!lane && !!under?.closest('[data-drop-whole]') && lane.contains(under);
    const own = whole && zone === s.from;
    for (const each of this.root.querySelectorAll<HTMLElement>('[data-lane]')) {
      each.classList.toggle('wl-lit', each === lane && !!status && !refused && !own);
      each.classList.toggle('wl-over', each === lane && refused);
    }
    document.documentElement.classList.toggle('wl-nope', refused);
    s.whole = whole && !own && !refused && status !== undefined ? zone : null;
    if (!zone || status === undefined || refused || whole) this.place(null, -1);
    else {
      const sorts = zone.dataset['sorting'] !== 'off';
      this.place(zone, sorts ? this.slot(zone, y) : this.itemsIn(zone, s.item).length);
    }
    this.say(status);
    if (this.hooks.line) this.uncover(s);
  }

  /** The line's "Lands here" fades while the copy or its words stand over any of it, so it shows whole or not at all, never a sliver past the copy's edge. */
  private uncover(s: Drag<T>): void {
    const tag = s.preview?.isConnected ? s.preview.querySelector('.wl-lands') : null;
    if (!tag || !s.preview) return;
    const at = tag.getBoundingClientRect();
    const over = (r: DOMRect | undefined) =>
      !!r?.width &&
      r.left < at.right &&
      r.right > at.left &&
      r.top < at.bottom &&
      r.bottom > at.top;
    const copy = (s.narrowed && s.thin ? s.thin : s.clone).getBoundingClientRect();
    s.preview.classList.toggle('wl-under', over(copy) || over(s.says?.getBoundingClientRect()));
  }

  /** The words under the copy for where it would land now: a slot by its neighbours, a whole part, or nothing. */
  private say(status: Z | undefined): void {
    const s = this.drag;
    if (!s?.says || !this.hooks.says) return;
    let words: string | null = null;
    if (status !== undefined && s.whole) words = this.hooks.says(s.card, status, { whole: true });
    else if (status !== undefined && s.zone && s.preview?.isConnected) {
      const items = this.itemsIn(s.zone, s.item);
      words = this.hooks.says(s.card, status, {
        whole: false,
        above: items[s.index - 1]?.dataset['key'],
        below: items[s.index]?.dataset['key'],
      });
    }
    s.says.textContent = words ?? '';
  }

  /** Over a group of lanes but between them (the Done column's space under its sections): the nearest lane of the group, as the whole column is a target. */
  private nearestLane(under: Element | null, y: number): HTMLElement | null {
    // The open Done column's space below its sections is the panel's own, outside the lanes' group.
    const group =
      under?.closest('[data-lanes]') ??
      under?.closest('app-board-done-panel')?.querySelector('[data-lanes]');
    if (!group) return null;
    let best: HTMLElement | null = null;
    let distance = Infinity;
    for (const lane of group.querySelectorAll<HTMLElement>('[data-lane]')) {
      const r = lane.getBoundingClientRect();
      const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      if (d < distance) [best, distance] = [lane, d];
    }
    return best;
  }

  private slot(zone: HTMLElement, y: number): number {
    const s = this.drag as Drag<T>;
    const list = this.itemsIn(zone, s.item);
    const top = zone.getBoundingClientRect().top;
    // With the line nothing moves while it is held: the items stand where they are drawn, with no hole to measure past.
    const holeEl = this.hooks.line
      ? null
      : s.preview?.parentElement === zone
        ? s.preview
        : s.item.parentElement === zone && !s.item.hidden
          ? s.item
          : null;
    const gap = parseFloat(getComputedStyle(zone).rowGap) || 0;
    // Layout boxes (the zone is positioned), not drawn ones: the cards sliding out of the way and a hover lift never move the slot.
    const box = (el: HTMLElement) => ({ top: el.offsetTop, height: el.offsetHeight });
    const hole = holeEl ? { top: holeEl.offsetTop, height: holeEl.offsetHeight + gap } : null;
    return slotAt(list.map(box), hole, y - top);
  }

  /** Moves the preview to `index` of `zone` (null: out of every lane), the other cards sliding from where they were. */
  private place(zone: HTMLElement | null, index: number): void {
    const s = this.drag as Drag<T>;
    if (zone === s.zone && index === s.index && (zone !== null || !s.preview?.isConnected)) return;
    const sorts = zone?.dataset['sorting'] !== 'off';
    const home = !zone || (zone === s.from && (!sorts || index === s.originIndex));
    const was = s.preview?.isConnected ?? false;
    const lanes = new Set([s.zone, zone, s.from].filter((each): each is HTMLElement => !!each));
    s.zone = zone;
    s.index = index;
    const preview = home || !zone ? null : this.previewFor(zone);
    if (this.hooks.line) {
      for (const each of s.previews.values()) each.remove();
      if (preview && zone) this.line(preview, zone, index);
    } else
      this.flip(lanes, () => {
        for (const each of s.previews.values()) each.remove();
        s.item.hidden = !home && zone === s.from;
        if (preview && zone) zone.insertBefore(preview, this.itemsIn(zone, s.item)[index] ?? null);
      });
    s.preview = preview;
    if (preview && !was && !this.hooks.reduced())
      preview.animate?.(
        [
          { opacity: 0, transform: 'scale(.97)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: DRAG_MOTION.preview, easing: DRAG_MOTION.ease },
      );
    if (home && zone) s.index = s.originIndex;
  }

  /** The line at slot `index` of `zone`: before the item there (it takes no room, so it is placed on that item's top), or under the last one. */
  private line(mark: HTMLElement, zone: HTMLElement, index: number): void {
    const s = this.drag as Drag<T>;
    const items = this.itemsIn(zone, s.item);
    const next = items[index];
    const last = items[index - 1];
    zone.insertBefore(mark, next ?? last?.nextElementSibling ?? null);
    mark.style.top = `${next ? next.offsetTop : last ? last.offsetTop + last.offsetHeight : 0}px`;
  }

  /** The live preview for a lane: the card itself drawn at the slot; in a done section, whose rows are compact, a row with the card's key and title; the line (`line`), an empty item with its words. */
  private previewFor(zone: HTMLElement): HTMLElement {
    const s = this.drag as Drag<T>;
    const kind = this.hooks.line
      ? 'line'
      : zone.dataset['sorting'] === 'off' && !s.item.classList.contains('row')
        ? 'row'
        : 'card';
    let preview = s.previews.get(kind);
    if (!preview) {
      if (kind === 'line') {
        preview = quiet(document.createElement('li'));
        preview.classList.add('wl-line');
        for (const attr of s.item
          .getAttributeNames()
          .filter((name) => name.startsWith('_ngcontent')))
          preview.setAttribute(attr, '');
      } else if (kind === 'card') preview = quiet(s.item.cloneNode(true) as HTMLElement);
      else {
        preview = quiet(document.createElement('li'));
        const key = document.createElement('span');
        key.className = 'wl-preview-key';
        key.textContent = s.card.key;
        const title = document.createElement('span');
        title.className = 'wl-preview-title';
        title.textContent = s.card.title;
        preview.append(key, title);
        // The source's style scope, so the lanes' styles (board-drag.css) reach the built row.
        for (const attr of s.item
          .getAttributeNames()
          .filter((name) => name.startsWith('_ngcontent')))
          for (const el of [preview, key, title]) el.setAttribute(attr, '');
      }
      preview.classList.remove('wl-ghost', 'wl-landed');
      preview.removeAttribute('data-ghost');
      preview.hidden = false;
      preview.classList.add('wl-preview');
      const tag = document.createElement('span');
      tag.className = 'wl-lands';
      tag.textContent = LANDS;
      for (const attr of s.item.getAttributeNames().filter((name) => name.startsWith('_ngcontent')))
        tag.setAttribute(attr, '');
      preview.append(tag);
      s.previews.set(kind, preview);
    }
    return preview;
  }

  /** FLIP: measures the cards of `lanes`, changes the DOM, and slides each from where it was to where it is now. */
  private flip(lanes: ReadonlySet<HTMLElement>, mutate: () => void, except?: Element): void {
    if (this.hooks.reduced()) {
      mutate();
      return;
    }
    const items = [...lanes].flatMap((zone) => this.itemsIn(zone, except));
    const carrier = (each: HTMLElement) =>
      this.hooks.carrier ? each.closest(this.hooks.carrier) : null;
    // A row's box, less where its carrier stands: the carrier's own slide moves it the rest of the way.
    const box = (each: HTMLElement) => {
      const at = each.getBoundingClientRect();
      const from = carrier(each)?.getBoundingClientRect();
      return from ? new DOMRect(at.left - from.left, at.top - from.top, at.width, at.height) : at;
    };
    const before = new Map(items.map((each) => [each, box(each)]));
    mutate();
    // Every write first, then every read, then the animations: one layout for the lanes, not one per card (a long backlog froze for seconds at a time).
    const shown = [...before].filter(([each]) => each.isConnected && !each.hidden);
    for (const [each] of shown) this.rooms.get(each)?.cancel();
    for (const [each, was, now] of shown.map(([each, was]) => [each, was, box(each)] as const)) {
      const dx = was.left - now.left;
      const dy = was.top - now.top;
      if ((Math.abs(dx) < 1 && Math.abs(dy) < 1) || !was.width || !now.width) continue;
      // A carried row eases as its carrier slides (`--curve-move`) and from the same moment, so the two never pull apart mid-way.
      const held = carrier(each);
      const easing = held
        ? getComputedStyle(held).getPropertyValue('--curve-move').trim() || DRAG_MOTION.ease
        : DRAG_MOTION.ease;
      const room = each.animate?.(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
        { duration: DRAG_MOTION.room, easing },
      );
      // Started now, as the carrier's slide is (`BacklogGroup`): a pending start would begin a frame after it.
      if (room && held) room.startTime = document.timeline.currentTime;
      if (room) this.rooms.set(each, room);
    }
  }

  /** Whether the pointer pushes a scroller past its right end (`scrollers`' `reach`) that can still move that way: a lane there, the folded Done rail, takes nothing until the strip stands at its end (the owner's choice C, 2026-12-24), so a card carried onto the rail from a board at its start goes home (the flow scan's overshoot, 2026-12-18). Only the right end: no lane stands left of the strip inside the root. Less than a pixel left is the end: a scroll may stop half a pixel short of the rounded widths. A drag with no such scroller (the backlog) asks nothing. */
  private pushes(x: number, y: number): boolean {
    if (!this.drag?.reach) return false;
    const box = this.scrollers(x, y).find((each) => each.reach)?.box;
    return !!box && x >= box.right && box.maxLeft - box.scrollLeft >= 1;
  }

  /** The scrollers around the point under the pointer, innermost first and the page last: those inside the page's root (the board's strip, the Done column), found through anything that stands over them (a toast), the strip the pointer pushes past its end (`reach`), and the document; never one beside the root (the sidebar). Each with its box clipped to the window, so a list taller than the window scrolls at the window's edge. */
  private scrollers(x: number, y: number): { el: HTMLElement; box: ScrollBox; reach?: true }[] {
    const page = document.scrollingElement as HTMLElement | null;
    const found: { el: HTMLElement; box: ScrollBox; reach?: true }[] = [];
    const add = (
      el: HTMLElement,
      r: { left: number; top: number; right: number; bottom: number },
      sideways: boolean,
      down: boolean,
    ) =>
      found.push({
        el,
        box: {
          left: Math.max(r.left, 0),
          top: Math.max(r.top, 0),
          right: Math.min(r.right, innerWidth),
          bottom: Math.min(r.bottom, innerHeight),
          scrollLeft: el.scrollLeft,
          scrollTop: el.scrollTop,
          maxLeft: sideways ? el.scrollWidth - el.clientWidth : 0,
          maxTop: down ? el.scrollHeight - el.clientHeight : 0,
        },
      });
    const scrolls = (overflow: string) => overflow === 'auto' || overflow === 'scroll';
    // The page's own element under the pointer, through whatever stands over it (a toast over the strip's foot).
    const under = document.elementsFromPoint?.(x, y).find((each) => this.root.contains(each));
    for (let el = under ?? null; el && el !== page; el = el.parentElement) {
      if (!(el instanceof HTMLElement) || !this.root.contains(el)) continue;
      const style = getComputedStyle(el);
      if (scrolls(style.overflowX) || scrolls(style.overflowY))
        add(el, el.getBoundingClientRect(), scrolls(style.overflowX), scrolls(style.overflowY));
    }
    // Past either end of a scroller that reaches beyond itself (`data-reach`, the board's strip), level with it and over nothing of the page that scrolls (the folded Done rail, the gutter, the window's edge), the pointer pushes it sideways as from its very edge: a push at the board's side scrolls the strip (flow scan 2026-12-18). Over the open Done column, a scroller of its own, it does not, nor left of the page's root, over the sidebar (the owner's choice C, 2026-12-24).
    if (found.length === 0 && x >= this.root.getBoundingClientRect().left)
      for (const el of this.root.querySelectorAll<HTMLElement>('[data-reach]')) {
        const r = el.getBoundingClientRect();
        if (y < r.top || y > r.bottom || (x >= r.left && x <= r.right)) continue;
        found.push({
          el,
          reach: true,
          box: {
            left: Math.min(x, r.left),
            top: r.top,
            right: Math.max(x, r.right),
            bottom: r.bottom,
            scrollLeft: el.scrollLeft,
            scrollTop: 0,
            maxLeft: el.scrollWidth - el.clientWidth,
            maxTop: 0,
          },
        });
      }
    if (page)
      add(
        page,
        { left: 0, top: 0, right: page.clientWidth, bottom: page.clientHeight },
        true,
        true,
      );
    return found;
  }

  /** Near a scroller's edge (`edgeScroll`), after the pointer rests there, that scroller scrolls, faster nearer the edge, by the time each frame took; the slot follows. A step below a pixel is carried to the next frame, so the slowest speed still moves. */
  private autoscroll(now: number): void {
    const s = this.drag;
    if (!s || this.phase !== 'lifted') return;
    const found = this.scrollers(s.x, s.y);
    const go = edgeScroll(
      found.map((each) => each.box),
      s.x,
      s.y,
      this.hooks.reduced(),
    );
    const dt = Math.min(50, s.last ? now - s.last : 0);
    s.last = now;
    if (!go.x && !go.y) s.edgeSince = 0;
    else if (!s.edgeSince) s.edgeSince = now;
    if ((go.x || go.y) && now - s.edgeSince >= (this.hooks.rest ?? DRAG_MOTION.rest)) {
      let moved = false;
      for (const [axis, prop] of [
        ['x', 'scrollLeft'],
        ['y', 'scrollTop'],
      ] as const) {
        const way = go[axis];
        const el = way && found[way.box]?.el;
        if (!way || !el) {
          s.carry[axis] = 0;
          continue;
        }
        const step = (way.speed * dt) / 1000 + s.carry[axis];
        const whole = Math.trunc(step);
        s.carry[axis] = step - whole;
        if (!whole) continue;
        const was = el[prop];
        el[prop] = was + whole;
        moved ||= el[prop] !== was;
      }
      if (moved) this.target(s.x, s.y);
    } else s.carry = { x: 0, y: 0 };
    // With the line nothing the drag does moves the lists, but what lies under a still pointer can still change (rows arriving, a group read back): the slot, the light and the words follow every frame.
    if (this.hooks.line && this.drag === s && this.phase === 'lifted') this.target(s.x, s.y);
    s.raf = requestAnimationFrame((t) => this.autoscroll(t));
  }

  private fly(
    s: Drag<T>,
    to: { left: number; top: number; width: number; height: number },
    duration: number,
    easing: string,
    done: () => void,
  ): void {
    if (this.hooks.reduced() || typeof s.clone.animate !== 'function') {
      done();
      return;
    }
    const style = getComputedStyle(s.clone);
    const width = parseFloat(style.width);
    const height = parseFloat(style.height);
    // A slot less than half the card's width (the board's folded Done rail): the card keeps its own size, so its text never re-wraps, and shrinks into the slot's middle as it fades.
    const into = to.width < width / 2;
    s.clone.classList.add('flying');
    if (into) s.clone.style.transformOrigin = '50% 50%';
    const animation = s.clone.animate(
      [
        {
          left: style.left,
          top: style.top,
          width: style.width,
          height: style.height,
          transform: style.transform,
        },
        into
          ? {
              left: `${to.left + (to.width - width) / 2}px`,
              top: `${to.top + (to.height - height) / 2}px`,
              width: style.width,
              height: style.height,
              transform: `scale(${(to.width / width).toFixed(3)})`,
              opacity: 0,
            }
          : {
              left: `${to.left}px`,
              top: `${to.top}px`,
              width: `${to.width}px`,
              height: `${to.height}px`,
              transform: 'none',
            },
      ],
      { duration, easing: into ? DRAG_MOTION.ease : easing, fill: 'forwards' },
    );
    animation.onfinish = done;
    animation.oncancel = done;
  }

  private stop(s: Drag<T>): void {
    cancelAnimationFrame(s.raf);
    clearTimeout(s.idle);
    // The copy shown flies; the other goes.
    if (s.thin) {
      if (s.narrowed) [s.clone, s.thin] = [s.thin, s.clone];
      s.thin.remove();
      s.thin = null;
    }
    for (const each of this.root.querySelectorAll('[data-lane]'))
      each.classList.remove('wl-lit', 'wl-over', 'wl-from');
    document.documentElement.classList.remove('wl-dragging', 'wl-nope');
  }

  private restore(s: Drag<T>): void {
    for (const each of s.previews.values()) each.remove();
    s.item.hidden = false;
    s.item.inert = false;
    s.item.classList.remove('wl-ghost');
    delete s.item.dataset['ghost'];
  }

  private drop(): void {
    const s = this.drag;
    if (!s) return;
    if (s.whole) return this.dropWhole(s, s.whole);
    const zone = s.zone;
    const preview = s.preview;
    if (!zone || !preview?.isConnected) return this.back();
    const status = this.hooks.status(zone.dataset['zone'] ?? '');
    if (status === undefined) return this.back();
    this.phase = 'settling';
    this.stop(s);
    // The slot's neighbours as the preview shows them now: the page hears the drop only after the flight, when its lists may have changed.
    const items = this.itemsIn(zone, s.item);
    const above = items[s.index - 1]?.dataset['key'];
    const below = items[s.index]?.dataset['key'];
    const to = this.hooks.line ? this.slotBox(s, zone, preview) : preview.getBoundingClientRect();
    const finish = () => {
      if (this.drag !== s) return;
      // With the line, the rows make room only now: those under the slot slide down and those under the ghost up, instead of jumping.
      this.flip(
        new Set(this.hooks.line ? [zone, s.from] : []),
        () => {
          this.restore(s);
          this.hooks.dropped({
            card: s.card,
            to: status,
            index: s.index,
            within: zone === s.from,
            previousIndex: s.originIndex,
            outside: false,
            above,
            below,
          });
          this.hooks.render();
        },
        s.item,
      );
      s.clone.remove();
      this.drag = null;
      this.phase = 'idle';
      this.hooks.landed();
      this.landedRing(s.card.key);
      this.refocus(s.card.key, s.focus, zone);
    };
    this.fly(s, to, DRAG_MOTION.settle, DRAG_MOTION.spring, finish);
  }

  /** Where the item will stand once dropped at the line: on it, as tall as it is, or a row higher in its own list when its ghost above the line goes. */
  private slotBox(s: Drag<T>, zone: HTMLElement, mark: HTMLElement) {
    const at = mark.getBoundingClientRect();
    const height = s.item.offsetHeight || s.height;
    const up = zone === s.from && s.item.offsetTop < mark.offsetTop ? height : 0;
    return { left: at.left, width: at.width, top: at.top - up, height };
  }

  /** A drop on a part with no slot: the copy shrinks into the start of that part as it fades (the item shows where the page puts it, or not yet), and the page hears it with `whole`. */
  private dropWhole(s: Drag<T>, zone: HTMLElement): void {
    const status = this.hooks.status(zone.dataset['zone'] ?? '');
    if (status === undefined) return this.back();
    this.phase = 'settling';
    this.stop(s);
    const lane = zone.closest('[data-lane]');
    const part = (lane?.querySelector('[data-drop-whole]') ?? lane ?? zone).getBoundingClientRect();
    const to = { left: part.left, top: part.top, width: part.width / 3, height: part.height };
    this.fly(s, to, DRAG_MOTION.settle, DRAG_MOTION.ease, () => {
      if (this.drag !== s) return;
      this.flip(new Set(this.hooks.line ? [s.from] : []), () => {
        this.restore(s);
        this.hooks.dropped({
          card: s.card,
          to: status,
          index: -1,
          within: zone === s.from,
          previousIndex: s.originIndex,
          outside: false,
          whole: true,
        });
        this.hooks.render();
      });
      s.clone.remove();
      this.drag = null;
      this.phase = 'idle';
      this.hooks.landed();
      this.landedRing(s.card.key);
      this.refocus(s.card.key, s.focus, zone);
    });
  }

  /** Puts the card back: the preview leaves (the cards slide back), the copy flies to the ghost, and the page hears that nothing moved. */
  private back(): void {
    const s = this.drag;
    if (!s) return;
    this.phase = 'settling';
    this.stop(s);
    this.flip(new Set([s.zone, s.from].filter((each): each is HTMLElement => !!each)), () => {
      for (const each of s.previews.values()) each.remove();
      s.item.hidden = false;
    });
    this.fly(s, s.item.getBoundingClientRect(), DRAG_MOTION.back, DRAG_MOTION.ease, () =>
      this.finishBack(s),
    );
  }

  private finishBack(s: Drag<T>): void {
    if (this.drag !== s) return;
    this.stop(s);
    this.restore(s);
    s.clone.remove();
    this.drag = null;
    this.phase = 'idle';
    this.hooks.dropped({
      card: s.card,
      to: this.hooks.status(s.from.dataset['zone'] ?? '') as Z,
      index: s.originIndex,
      within: true,
      previousIndex: s.originIndex,
      outside: true,
    });
    this.hooks.landed();
    this.refocus(s.card.key, s.focus);
  }

  /** Focus back on the card (in its new place after a drop), on the control that had it, unless a dialog took it meanwhile (the move panel for a resolution). A lane that does not show the card it took (the board's folded Done column) takes the focus on its `data-lane-focus` control. */
  private refocus(key: string, on: 'handle' | 'link', lane?: HTMLElement): void {
    if (document.querySelector('.cdk-overlay-container [role="dialog"]')) return;
    const item = this.root.querySelector<HTMLElement>(`li[data-key="${key}"]`);
    const target =
      (on === 'handle'
        ? item?.querySelector<HTMLElement>(`${this.hooks.handle ?? 'app-board-handle'} button`)
        : null) ??
      item?.querySelector<HTMLElement>('a') ??
      (item ? null : lane?.closest('[data-lane]')?.querySelector<HTMLElement>('[data-lane-focus]'));
    target?.focus({ preventScroll: true });
  }

  /** The card in its new place takes the orange ring, which fades. */
  private landedRing(key: string): void {
    if (this.hooks.reduced()) return;
    const item = this.root.querySelector<HTMLElement>(`li[data-key="${key}"]`);
    if (!item) return;
    item.classList.remove('wl-landed');
    void item.offsetWidth;
    item.classList.add('wl-landed');
    setTimeout(() => item.classList.remove('wl-landed'), DRAG_MOTION.ring);
  }
}
