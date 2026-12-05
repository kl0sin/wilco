import { CdkConnectedOverlay, CdkOverlayOrigin } from '@angular/cdk/overlay';
import {
  Component,
  DestroyRef,
  ElementRef,
  InjectionToken,
  type Signal,
  afterRenderEffect,
  booleanAttribute,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { MENU_POSITIONS, MENU_POSITIONS_START } from '../ui/atoms/menu';
import { Chip } from '../ui/atoms/chip';
import { folded } from './filters';

/** The page's label filter, where there is one (the board): the labels it shows now, and a label pressed on the card `key`, which the page adds to the address or takes out of it. Without it the chips are words only (the backlog, which has no filters). */
export interface LabelFilter {
  readonly active: Signal<readonly string[]>;
  pick(label: string, key: string): void;
}
export const LABEL_FILTER = new InjectionToken<LabelFilter>('LABEL_FILTER');

/** Which labels show on one line (board-labels prototype, variant A): as many as fit with room kept for "+N" (`more(n)` is its width showing n), the first shrunk (to `least` at least) rather than none; a matching label (`match`, the first the filter names) hidden behind "+N" takes the last visible place, so the card says why it matched, and the count stays. `cap` is a width the chip `index` is held to. With `giveWay` (the board card only, plan decision 25), where even "+N" has no room the labels give way entirely, "+N" too (`gone`); without it "+N" stays, as the issue list's rows keep it. */
export function fitLabels(
  widths: readonly number[],
  room: number,
  gap: number,
  more: (hidden: number) => number,
  match = -1,
  least = 48,
  giveWay = false,
): { shown: number[]; cap: { index: number; width: number } | null; gone?: true } {
  const n = widths.length;
  const width = (i: number) => widths[i] ?? 0;
  let used = 0;
  let count = 0;
  for (let i = 0; i < n; i++) {
    const rest = n - i - 1;
    const need = (i ? gap : 0) + width(i) + (rest ? gap + more(rest) : 0);
    if (used + need > room + 0.5) break;
    used += (i ? gap : 0) + width(i);
    count++;
  }
  let cap: { index: number; width: number } | null = null;
  if (!count) {
    const first = room - (n > 1 ? gap + more(n - 1) : 0);
    if (first < least)
      return giveWay && more(n) > room + 0.5
        ? { shown: [], cap: null, gone: true }
        : { shown: [], cap: null };
    count = 1;
    if (first < width(0)) cap = { index: 0, width: first };
  }
  const shown = Array.from({ length: count }, (_, i) => i);
  if (match >= count && count > 0) {
    shown.pop();
    cap = null;
    const before = shown.reduce((sum, i, at) => sum + (at ? gap : 0) + width(i), 0);
    const left = room - before - (shown.length ? gap : 0) - (gap + more(n - count));
    if (left < width(match)) cap = { index: match, width: Math.max(least, left) };
    shown.push(match);
  }
  return { shown, cap };
}

/** What the card's or the row's link says for its labels, all of them, in their order. */
export const labelSentence = (labels: readonly string[]): string =>
  $localize`Labels: ${labels.join(', ')}:labels:.`;

/** An issue's labels on one line (board-labels prototype, variant A; docs/design/design-system.md 5.2 Label chips): the label chip (`app-chip tone="label"`), each capped and ending in an ellipsis, as many as the line holds (measured with a ResizeObserver, on fonts loaded and on every change, never guessed from the words), then "+N". Pointer shortcuts only: hidden from screen readers and out of the tab order, since the link the caller describes with `labelSentence` says every label and the page's Label filter is the keyboard's way. With the page's `LABEL_FILTER` a chip is a button that filters by its label (a press never takes focus, and a press that travels is the card's drag: `data-lifts`), the filtered label wears the ink ring, and "+N" opens every label in a small popover on a click or a tap only, never on hover or focus; Escape or a press outside closes it. Without it the chips and "+N" are words. */
@Component({
  selector: 'app-label-chips',
  host: {
    'aria-hidden': 'true',
    '[class.pickable]': '!!filter',
    '(mousedown)': 'hold($event)',
  },
  imports: [Chip, CdkConnectedOverlay, CdkOverlayOrigin],
  template: `
    @for (label of labels(); track $index) {
      @if (filter) {
        <button
          type="button"
          class="label"
          tabindex="-1"
          data-lifts
          [class.on]="isOn(label)"
          [title]="label"
          (click)="pick(label)"
        >
          <app-chip tone="label">{{ label }}</app-chip>
        </button>
      } @else {
        <app-chip class="label" tone="label" [title]="label">{{ label }}</app-chip>
      }
    }
    @if (filter) {
      <button
        type="button"
        class="more"
        tabindex="-1"
        cdkOverlayOrigin
        #origin="cdkOverlayOrigin"
        [hidden]="!hidden()"
        [attr.aria-expanded]="open()"
        (click)="toggle($event)"
      >
        <app-chip tone="label">+{{ hidden() }}</app-chip>
      </button>
      <ng-template
        cdkConnectedOverlay
        [cdkConnectedOverlayOrigin]="origin"
        [cdkConnectedOverlayOpen]="open()"
        [cdkConnectedOverlayPositions]="positions"
        [cdkConnectedOverlayPush]="true"
        [cdkConnectedOverlayViewportMargin]="8"
        (overlayOutsideClick)="close($event)"
        (overlayKeydown)="key($event)"
        (detach)="open.set(false)"
      >
        <div class="wl-menu-panel wl-label-pop" aria-hidden="true" (mousedown)="hold($event)">
          <p class="head" i18n>Labels on {{ issueKey() }}</p>
          <div class="all">
            @for (label of labels(); track $index) {
              <button
                type="button"
                class="label"
                tabindex="-1"
                [class.on]="isOn(label)"
                (click)="pick(label)"
              >
                <app-chip tone="label">{{ label }}</app-chip>
              </button>
            }
          </div>
          @if (touch()) {
            <p i18n>Tap a label to filter the board.</p>
          } @else {
            <p i18n>Click a label to filter the board.</p>
          }
        </div>
      </ng-template>
    } @else {
      <span class="more" [hidden]="!hidden()"
        ><app-chip tone="label">+{{ hidden() }}</app-chip></span
      >
    }
    <!-- Out of sight: "+N" measured with each number the fit asks about. -->
    <span class="more probe"
      ><app-chip tone="label"><span #digits>+0</span></app-chip></span
    >
  `,
  styles: `
    /* --label-cap is a chip's widest (about 18 characters); --label-on is the filtered label's ink ring. */
    :host {
      --label-cap: 136px;
      --label-on: inset 0 0 0 1.5px var(--text);
      --label-reach: calc(var(--space-2) * -1);
      position: relative;
      display: flex;
      align-items: center;
      gap: var(--space-6);
      min-inline-size: 0;
    }
    /* Raised over the card link's stretched hit area, as the Move to handle is. */
    :host(.pickable) {
      z-index: var(--z-content);
    }
    .label,
    .more {
      position: relative;
      display: flex;
      flex: none;
      min-inline-size: 0;
    }
    .label {
      max-inline-size: var(--label-cap);
    }
    .more app-chip {
      color: var(--text3);
      font-variant-numeric: tabular-nums;
    }
    [hidden] {
      display: none;
    }
    .probe {
      position: absolute;
      visibility: hidden;
      pointer-events: none;
    }
    button {
      margin: 0;
      padding: 0;
      border: 0;
      border-radius: var(--radius-pill);
      background: none;
      font: inherit;
      color: inherit;
      cursor: pointer;
    }
    button app-chip {
      transition:
        background-color var(--dur-fast) var(--curve-out),
        box-shadow var(--dur-fast) var(--curve-out);
    }
    @media (hover: hover) {
      button:hover app-chip,
      .more[aria-expanded='true'] app-chip {
        background: var(--hover);
        box-shadow: var(--ring-control);
      }
    }
    .on app-chip,
    .on:hover app-chip {
      box-shadow: var(--label-on);
      font-weight: var(--fw-strong);
    }
    /* A finger's chip reaches into the gaps round it, so a tap just under the title does not open the issue. */
    @media (pointer: coarse) {
      button::after {
        content: '';
        position: absolute;
        inset: var(--label-reach);
      }
    }
    /* The popover: the menu panel, every label whole and wrapped; a long list scrolls inside it (the filter menu's rule), and where neither side of "+N" has room the panel is pushed into the window. */
    .wl-label-pop {
      --menu-min-width: 0;
      --label-pop-max: 300px;
      --label-pop-list-max: min(240px, 30dvh);
      gap: var(--space-8);
      max-inline-size: var(--label-pop-max);
    }
    .wl-label-pop p {
      margin: 0 var(--space-2);
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      color: var(--text3);
    }
    .wl-label-pop .head {
      font-weight: var(--fw-strong);
    }
    .all {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-6);
      max-block-size: var(--label-pop-list-max);
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    .all .label {
      max-inline-size: 100%;
    }
    .all app-chip {
      padding-block: var(--space-2);
      white-space: normal;
      overflow-wrap: anywhere;
    }
  `,
})
export class LabelChips {
  readonly labels = input.required<readonly string[]>();
  /** The card's or row's key: the popover's heading, and the card a pick came from. */
  readonly issueKey = input.required<string>();
  /** Where even "+N" has no room, the labels give way entirely, "+N" too (the board card's one chip line, links design; the card's link still says every label). */
  readonly giveWay = input(false, { transform: booleanAttribute });
  protected readonly filter = inject(LABEL_FILTER, { optional: true });
  /** How many labels "+N" holds. */
  protected readonly hidden = signal(0);
  protected readonly open = signal(false);
  /** The popover was opened by a finger: its hint says Tap. */
  protected readonly touch = signal(false);
  /** Under "+N" from its start, or from its end where the window has no room on that side (a narrow screen). */
  protected readonly positions = [...MENU_POSITIONS_START, ...MENU_POSITIONS];
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    afterRenderEffect(() => {
      this.labels();
      this.giveWay();
      this.filter?.active();
      this.fit();
    });
    const destroy = inject(DestroyRef);
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(() => this.fit());
      observer.observe(this.host);
      this.observer = observer;
      destroy.onDestroy(() => observer.disconnect());
    }
    void document.fonts?.ready.then(() => {
      if (this.host.isConnected) this.fit();
    });
    // A press anywhere else (a card picked up, a scroll bar) closes the popover; the press on "+N" is its own toggle.
    const press = (event: PointerEvent) => {
      const at = event.target as Element | null;
      if (!at?.closest('.wl-label-pop') && !this.host.querySelector('.more')?.contains(at))
        this.open.set(false);
    };
    effect((cleanup) => {
      if (!this.open()) return;
      document.addEventListener('pointerdown', press, { capture: true });
      cleanup(() => document.removeEventListener('pointerdown', press, { capture: true }));
    });
  }

  protected isOn(label: string): boolean {
    return !!this.filter?.active().some((each) => folded(each) === folded(label));
  }

  /** A press never moves focus to a chip, which screen readers do not see. */
  protected hold(event: MouseEvent): void {
    if ((event.target as Element | null)?.closest('button')) event.preventDefault();
  }

  protected pick(label: string): void {
    this.open.set(false);
    this.filter?.pick(label, this.issueKey());
  }

  protected toggle(event: MouseEvent): void {
    this.touch.set((event as PointerEvent).pointerType === 'touch');
    this.open.update((open) => !open);
  }

  protected close(event: MouseEvent): void {
    if (!this.host.querySelector('.more')?.contains(event.target as Node)) this.open.set(false);
  }

  protected key(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    this.open.set(false);
  }

  /** One line, as many as fit, measured; unmeasured (no layout yet: the probe has no width) every chip shows and "+N" does not. A line laid out with no room at all (the board card's, its blocked and stuck chips taking it) is measured: "+N", or nothing where the labels give way. */
  private observer: ResizeObserver | null = null;
  /** The box the labels sit in, watched too: a host shrunk to "+N" keeps its width when that box widens (a row's meta on a line of its own), so it would never be fitted again. Taken on the first fit with a layout, since a host out of sight (a narrow card's row) has none. */
  private room: Element | null = null;

  private fit(): void {
    const box = this.host.offsetParent;
    if (box && box !== this.room && this.observer) {
      if (this.room) this.observer.unobserve(this.room);
      this.observer.observe(box);
      this.room = box;
    }
    const items = [...this.host.querySelectorAll<HTMLElement>(':scope > .label')];
    for (const item of items) {
      item.hidden = false;
      item.style.maxWidth = '';
    }
    const room = this.host.clientWidth;
    const digits = this.host.querySelector<HTMLElement>('.probe span');
    const probe = this.host.querySelector<HTMLElement>('.probe');
    if (!digits || !probe || !probe.getBoundingClientRect().width) {
      this.hidden.set(0);
      return;
    }
    const gap = parseFloat(getComputedStyle(this.host).columnGap) || 0;
    const widths = items.map((item) => item.getBoundingClientRect().width);
    const more = (n: number) => {
      digits.textContent = `+${n}`;
      return probe.getBoundingClientRect().width;
    };
    const match = this.labels().findIndex((label) => this.isOn(label));
    const { shown, cap, gone } = fitLabels(widths, room, gap, more, match, 48, this.giveWay());
    items.forEach((item, i) => (item.hidden = !shown.includes(i)));
    const capped = cap && items[cap.index];
    if (capped) capped.style.maxWidth = `${cap.width}px`;
    this.hidden.set(gone ? 0 : items.length - shown.length);
  }
}
