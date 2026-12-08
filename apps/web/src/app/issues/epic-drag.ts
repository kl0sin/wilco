import { SAYS_ROOM, edgeScroll, isDrag, keptIn } from './pointer-drag';

/** Where an epic's group is let go: before or after another epic. */
export type EpicPlace = { before: string } | { after: string };

/** What the page tells the epics' drag and hears from it. */
export interface EpicDragHooks {
  /** Whether a pick-up may start now (a person who may plan, from 900 px). */
  enabled(): boolean;
  reduced(): boolean;
  /** The words under the lifted head for a place ("Before Driver app works offline…"). */
  says(place: EpicPlace): string;
  dropped(key: string, place: EpicPlace): void;
  /** A group was picked up (it lifted past the threshold): the backlog closes the issue preview (issue preview design call 43). */
  lifted?(): void;
}

/** How far into a group's top a pointer still means "before it": half the group, at most this. */
const BEFORE_BAND = 40;

/** The drag of an epic's group by its grip between the other epics' heads (epics design, "Moves, one rule"; the prototype's epic drag): written apart from `PointerDrag`, whose items are rows with a live preview, because a group is as tall as its rows. A press on an epic's head (`div[listhead]` in `app-backlog-group`, its fold included, its link not) past the drag threshold lifts a copy of the group's head, at most 480 px wide, 16 px right of and below the pointer so the line above the target stays in view, and never past the window's edges; the group under the pointer takes a line above or below it and the copy says "Before …" or "After …". Near the window's top or bottom the page scrolls, as a row's drag does. A release on a line tells the page; Escape, a release elsewhere, a pointer cancel or the window losing focus put it back and tell nothing. "No epic" is never a target and never moves. */
export class EpicDrag {
  private press: { group: HTMLElement; key: string; x: number; y: number } | null = null;
  private drag: {
    group: HTMLElement;
    key: string;
    ghost: HTMLElement;
    says: HTMLElement;
    line: HTMLElement;
    x: number;
    y: number;
    target: EpicPlace | null;
    raf: number;
    last: number;
    carry: number;
  } | null = null;
  private swallow = false;
  private readonly off: (() => void)[] = [];

  constructor(
    private readonly root: HTMLElement,
    private readonly hooks: EpicDragHooks,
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
    on(window, 'pointermove', (e) => this.move(e));
    on(window, 'pointerup', () => this.up());
    on(window, 'pointercancel', () => this.end(false));
    on(window, 'blur', () => this.end(false));
    on(window, 'keydown', (e) => this.key(e), { capture: true });
    on(document, 'click', (e) => this.click(e), { capture: true });
    on(window, 'scroll', () => this.drag && this.target(), { capture: true, passive: true });
  }

  destroy(): void {
    this.end(false);
    for (const off of this.off) off();
  }

  private down(e: PointerEvent): void {
    if (e.button !== 0 || this.drag || !this.hooks.enabled()) return;
    // The whole head is the surface, as a row is its own; its fold too (a click without travel still folds), not its link.
    const target = e.target as Element | null;
    if (target?.closest?.('a, input, button:not(.fold)')) return;
    const group = target?.closest?.('div[listhead]')?.closest<HTMLElement>('app-backlog-group');
    const key = group?.dataset['group']?.slice('epic:'.length);
    if (!group || !key || key === 'none') return;
    this.press = { group, key, x: e.clientX, y: e.clientY };
  }

  private move(e: PointerEvent): void {
    const press = this.press;
    if (press && !this.drag) {
      if (!isDrag(e.clientX - press.x, e.clientY - press.y)) return;
      this.start(press);
      this.press = null;
    }
    if (!this.drag) return;
    this.drag.x = e.clientX;
    this.drag.y = e.clientY;
    this.target();
  }

  private up(): void {
    this.press = null;
    if (!this.drag) return;
    // The click the release makes (on a fold) opens and closes nothing.
    this.swallow = true;
    setTimeout(() => (this.swallow = false));
    this.end(true);
  }

  private key(e: KeyboardEvent): void {
    if (e.key !== 'Escape' || !this.drag) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.end(false);
  }

  private click(e: MouseEvent): void {
    if (!this.swallow) return;
    e.preventDefault();
    e.stopPropagation();
    this.swallow = false;
  }

  private start(press: { group: HTMLElement; key: string; x: number; y: number }): void {
    const head = press.group.querySelector<HTMLElement>('div[listhead]');
    if (!head) return;
    // The press is not held back (a click on the fold still folds and focuses it): what it began to select goes.
    getSelection()?.removeAllRanges();
    const scope = head.getAttributeNames().filter((name) => name.startsWith('_ngcontent'));
    const made = (className: string, tag = 'div') => {
      const el = document.createElement(tag);
      el.className = className;
      for (const attr of scope) el.setAttribute(attr, '');
      return el;
    };
    const ghost = made('wl-epic-ghost');
    const copy = head.cloneNode(true) as HTMLElement;
    for (const each of [copy, ...copy.querySelectorAll('[id]')]) each.removeAttribute('id');
    ghost.append(copy);
    const says = made('wl-epic-says', 'span');
    ghost.append(says);
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    ghost.style.inlineSize = `${Math.min(head.getBoundingClientRect().width, 480)}px`;
    const line = made('wl-epic-line');
    line.hidden = true;
    document.body.append(ghost, line);
    press.group.classList.add('wl-epic-moving');
    document.documentElement.classList.add('wl-dragging');
    this.drag = {
      group: press.group,
      key: press.key,
      ghost,
      says,
      line,
      x: press.x,
      y: press.y,
      target: null,
      raf: requestAnimationFrame((t) => this.autoscroll(t)),
      last: 0,
      carry: 0,
    };
    this.target();
    this.hooks.lifted?.();
  }

  /** The copy follows the pointer; the epic group under it takes the line and names the place. */
  private target(): void {
    const d = this.drag;
    if (!d) return;
    // 16 px right of and below the pointer, never past the window's edges (its words under it included).
    const at = keptIn(d.x, d.y, -16, -16, d.ghost.offsetWidth, d.ghost.offsetHeight, SAYS_ROOM);
    d.ghost.style.left = `${at.left}px`;
    d.ghost.style.top = `${at.top}px`;
    const under = document.elementFromPoint?.(d.x, d.y)?.closest<HTMLElement>('app-backlog-group');
    const key = under?.dataset['group']?.slice('epic:'.length);
    if (!under || !key || key === 'none' || under === d.group || !this.root.contains(under)) {
      d.target = null;
      d.line.hidden = true;
      d.says.textContent = '';
      return;
    }
    const r = under.getBoundingClientRect();
    const before = d.y < r.top + Math.min(r.height / 2, BEFORE_BAND);
    d.target = before ? { before: key } : { after: key };
    d.line.hidden = false;
    Object.assign(d.line.style, {
      left: `${r.left}px`,
      width: `${r.width}px`,
      top: `${before ? r.top - 6 : r.bottom + 4}px`,
    });
    d.says.textContent = this.hooks.says(d.target);
  }

  /** Near the window's top or bottom, after a rest, the page scrolls (the row drag's speeds); the target follows. */
  private autoscroll(now: number): void {
    const d = this.drag;
    if (!d) return;
    const page = document.scrollingElement as HTMLElement | null;
    if (page) {
      const go = edgeScroll(
        [
          {
            left: 0,
            top: 0,
            right: innerWidth,
            bottom: innerHeight,
            scrollLeft: 0,
            scrollTop: page.scrollTop,
            maxLeft: 0,
            maxTop: page.scrollHeight - page.clientHeight,
          },
        ],
        d.x,
        d.y,
        this.hooks.reduced(),
      ).y;
      const dt = Math.min(50, d.last ? now - d.last : 0);
      if (go) {
        const step = (go.speed * dt) / 1000 + d.carry;
        const whole = Math.trunc(step);
        d.carry = step - whole;
        if (whole) page.scrollTop += whole;
      } else d.carry = 0;
    }
    d.last = now;
    d.raf = requestAnimationFrame((t) => this.autoscroll(t));
  }

  private end(drop: boolean): void {
    this.press = null;
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    cancelAnimationFrame(d.raf);
    d.ghost.remove();
    d.line.remove();
    d.group.classList.remove('wl-epic-moving');
    document.documentElement.classList.remove('wl-dragging');
    if (drop && d.target) this.hooks.dropped(d.key, d.target);
  }
}
