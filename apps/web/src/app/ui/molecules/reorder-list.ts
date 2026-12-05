import { NgTemplateOutlet } from '@angular/common';
import {
  ApplicationRef,
  ChangeDetectorRef,
  Component,
  DOCUMENT,
  Directive,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  contentChild,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  TemplateRef,
} from '@angular/core';
import { announcePolitely } from '../atoms/announce';
import { reducedMotion, reordering, withReorderMotion } from '../atoms/reorder-motion';
import { ButtonDirective } from '../atoms/button';
import { Icon } from '../atoms/icon';
import { Enter, Leave } from '../atoms/enter-leave';

/** What a row template is given: the item, its place, and whether it is first or last. */
export interface ReorderRowContext<T> {
  $implicit: T;
  index: number;
  first: boolean;
  last: boolean;
}

/** The row's content, between the drag handle and the Move buttons: `<ng-template appReorderRow [appReorderRowOf]="items" let-item>`. `appReorderRowOf` only types the context. */
@Directive({ selector: 'ng-template[appReorderRow]' })
export class ReorderRowTemplate<T> {
  /** Types the template's context by the items passed to the list. */
  readonly appReorderRowOf = input<readonly T[]>([]);
  readonly template = inject<TemplateRef<ReorderRowContext<T>>>(TemplateRef);
  /** Never called at run time: it tells the template type checker what `let-item` holds. */
  static ngTemplateContextGuard<T>(
    directive: ReorderRowTemplate<T>,
    context: unknown,
  ): context is ReorderRowContext<T> {
    return directive !== null && context !== null;
  }
}

/** What comes after the Move buttons at the row's end (a row's More menu, settings-types frame 01). */
@Directive({ selector: 'ng-template[appReorderRowEnd]' })
export class ReorderRowEnd<T> {
  readonly appReorderRowEndOf = input<readonly T[]>([]);
  readonly template = inject<TemplateRef<ReorderRowContext<T>>>(TemplateRef);
  static ngTemplateContextGuard<T>(
    directive: ReorderRowEnd<T>,
    context: unknown,
  ): context is ReorderRowContext<T> {
    return directive !== null && context !== null;
  }
}

/** What goes under a row's line, across its content and its buttons' column (a status's resolutions and their editor, settings-statuses frames 01 and 05): `<ng-template appReorderRowBelow [appReorderRowBelowOf]="items" let-item>`. */
@Directive({ selector: 'ng-template[appReorderRowBelow]' })
export class ReorderRowBelow<T> {
  readonly appReorderRowBelowOf = input<readonly T[]>([]);
  readonly template = inject<TemplateRef<ReorderRowContext<T>>>(TemplateRef);
  static ngTemplateContextGuard<T>(
    directive: ReorderRowBelow<T>,
    context: unknown,
  ): context is ReorderRowContext<T> {
    return directive !== null && context !== null;
  }
}

type Direction = 'up' | 'down';
let lists = 0;

/** A list whose order a person changes (docs/design/design-system.md 5.5 Reorderable list, settings-controls frame 02): rows in a list card, each with a pointer-only drag handle (out of the tab order and hidden from assistive technology), the page's content, Move up and Move down (the keyboard and touch path: in sight on every row, except in the `dense` mode, where a pointer sees them only on the row it is over or that holds focus, transparent but in their place; none on the first row up or the last row down, their slot kept) and the page's end template. A move shows at once and the answer settles it (plan M7 Task 16, "Pending order"): the list draws its pending order inside a view transition (each row named `row-<id>` only while it slides; the page itself stays still), emits `moved`, and the page sends the command with `busy` on. When `busy` goes off, an answer in the same order clears the pending order without a change and says "Bug moved to position 2.", any other answer slides the row back and says "Bug was not moved."; nothing is said at the press. Focus stays on the pressed button, or goes to the row's other Move button when the pressed one is gone. Rows added later enter with `wl-enter`, rows removed fade out. Under reduced motion every move is instant. */
@Component({
  selector: 'app-reorder-list',
  host: { '[class.dense]': 'dense()' },
  imports: [Enter, Leave, NgTemplateOutlet, ButtonDirective, Icon],
  template: `
    <ul class="wl-list" [class.bare]="!framed()" [attr.aria-label]="label()">
      @for (item of shown(); track idOf()(item); let index = $index, first = $first, last = $last) {
        <li
          class="wl-row row"
          [attr.data-id]="idOf()(item)"
          [style.view-transition-name]="sliding() ? 'row-' + idOf()(item) : null"
          [class.dragged]="dragFrom() === index"
          [class.landing]="landing() === index && dragFrom() !== index"
          (dragstart)="dragStart($event, index)"
          (dragover)="dragOver($event, index)"
          (drop)="dropOn($event, index)"
          (dragend)="dragEnd($event)"
          (pointerup)="disarm($event)"
          [appEnter]="entering()"
          [appLeave]="'wl-fade-out'"
        >
          @if (!disabled()) {
            <span class="handle" aria-hidden="true" tabindex="-1" (pointerdown)="arm($event)"
              ><app-icon name="grip"
            /></span>
          }
          <div class="content">
            <ng-container
              *ngTemplateOutlet="row().template; context: { $implicit: item, index, first, last }"
            />
          </div>
          <div class="end">
            @if (!disabled() && shown().length > 1 && idOf()(item) !== editing()) {
              @if (first) {
                <span class="slot"></span>
              } @else {
                <button
                  type="button"
                  appButton="ghost"
                  size="sm"
                  class="move"
                  [attr.data-move]="'up'"
                  [attr.aria-label]="moveLabel(item, 'up')"
                  [unavailable]="busy()"
                  (click)="move(index, index - 1, 'up')"
                >
                  <app-icon name="arrow-up" />
                </button>
              }
              @if (last) {
                <span class="slot"></span>
              } @else {
                <button
                  type="button"
                  appButton="ghost"
                  size="sm"
                  class="move"
                  [attr.data-move]="'down'"
                  [attr.aria-label]="moveLabel(item, 'down')"
                  [unavailable]="busy()"
                  (click)="move(index, index + 1, 'down')"
                >
                  <app-icon name="arrow-down" />
                </button>
              }
            }
            @if (end(); as end) {
              <ng-container
                *ngTemplateOutlet="end.template; context: { $implicit: item, index, first, last }"
              />
            }
          </div>
          @if (below(); as below) {
            <div class="below">
              <ng-container
                *ngTemplateOutlet="below.template; context: { $implicit: item, index, first, last }"
              />
            </div>
          }
        </li>
      }
    </ul>
  `,
  styles: `
    :host {
      --reorder-move: var(--control-sm);
      --reorder-slot-edge: 1.5px;
      display: block;
      min-inline-size: 0;
    }
    /* In a card the page draws (one list per status category, settings-statuses frame 01): no card of its own. */
    .bare {
      border-radius: 0;
      background: none;
      box-shadow: none;
    }
    .row {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      column-gap: var(--space-12);
      padding: var(--space-16) var(--space-24);
      box-sizing: border-box;
      background: var(--card);
    }
    .content {
      grid-column: 2;
      min-inline-size: 0;
    }
    .handle {
      display: flex;
      color: var(--text3);
      cursor: grab;
    }
    .handle:hover {
      color: var(--text);
    }
    .end {
      grid-column: 3;
      display: flex;
      align-items: center;
      gap: var(--space-6);
      min-block-size: var(--control-md);
    }
    /* What goes under the row's line, across the content and the buttons' column (a status's resolutions, settings-statuses frame 01). */
    .below {
      grid-column: 2 / -1;
      min-inline-size: 0;
    }
    .move {
      --button-height: var(--reorder-move);
      --button-pad: 0;
      --button-width: var(--reorder-move);
      flex-shrink: 0;
      color: var(--text2);
    }
    .slot {
      flex-shrink: 0;
      inline-size: var(--reorder-move);
    }
    /* Dragging (the browser's own drag, started from the handle only): the row picked up fades, and the row it would land on shows the dashed slot (settings-controls frame 02). */
    .dragged > * {
      opacity: 0.4;
    }
    .landing {
      outline: var(--reorder-slot-edge) dashed var(--control-ring);
      outline-offset: calc(-1 * var(--space-4));
      background: color-mix(in srgb, var(--strip-track) 50%, transparent);
    }
    /* Dense: a list inside a menu panel (the Ideas list's Columns, as its prototype draws it): 34 px rows with no hairline between them, hover's fill, and Move up and Move down only while the pointer or focus is on the row, always on a touch screen. */
    :host(.dense) .row {
      column-gap: var(--space-8);
      min-block-size: calc(var(--control-md) + var(--space-2));
      padding: 0 var(--space-6) 0 var(--space-4);
      border-radius: var(--radius-md);
      box-shadow: none;
      background: none;
      transition: var(--transition-colors);
    }
    /* A content of two lines (a long field name) keeps the grip and the Move buttons on its first line: each sits in a box of the row's height at the row's top. */
    :host(.dense) .row {
      align-items: start;
    }
    :host(.dense) .handle,
    :host(.dense) .end {
      align-items: center;
      min-block-size: max(calc(var(--control-md) + var(--space-2)), var(--reorder-move));
    }
    /* The Move buttons' own room around their arrows spaces them; in a 340 px panel the name keeps the rest (a ten-letter name such as "Confidence" on one line beside a grouping's words and Options). */
    :host(.dense) .end {
      gap: var(--space-2);
    }
    :host(.dense) .row:hover {
      background: var(--hover);
    }
    /* Transparent, not gone: they keep their place in the tab order (a walk meets them after the row's own control) and the row never reflows as they show. */
    @media (hover: hover) {
      /* A pointer's size at every width (the touch size is for fingers), so the row keeps 34 px. */
      :host(.dense) {
        --reorder-move: var(--control-sm);
      }
      :host(.dense) .row:not(:hover, :focus-within) .move {
        opacity: 0;
      }
    }
    @media (width < 640px) {
      :host {
        --reorder-move: var(--control-xxl);
      }
      .row {
        column-gap: var(--space-8);
        padding-block: var(--space-6);
        padding-inline: var(--space-16) var(--space-6);
      }
      .end,
      :host(.dense) .end {
        gap: 0;
      }
    }
  `,
})
export class ReorderList<T> {
  /** The stored order. */
  readonly items = input.required<readonly T[]>();
  /** The list's name ("Issue types"). */
  readonly label = input.required<string>();
  /** For "Move Bug up" and "Bug moved to position 2." */
  readonly nameOf = input.required<(item: T) => string>();
  /** Tells rows apart, and names each one's slide. */
  readonly idOf = input.required<(item: T) => string>();
  /** Read-only: no handle and no buttons. */
  readonly disabled = input(false);
  /** A move is with the server: the controls stay in place, `aria-disabled`, and ignore clicks. The page turns it on in the same turn as it handles `moved` and off once the answer is in: the pending order settles only after busy went on and off, so a page that answers a move without ever turning busy on leaves the moved order on screen. */
  readonly busy = input(false);
  /** False when the list sits in a card the page draws (several lists under headings in one card): it draws no card of its own. */
  readonly framed = input(true);
  /** The id of a row being edited in place (a rename): its Move buttons give way to the editor's own Save and Cancel. */
  readonly editing = input<string | null>(null);
  /** Inside a menu panel: 34 px rows, the Move buttons shown on hover and focus with a pointer, always on touch, and kept in their place when transparent (see the styles). */
  readonly dense = input(false);
  readonly moved = output<{ from: number; to: number }>();

  protected readonly row = contentChild.required<ReorderRowTemplate<T>>(ReorderRowTemplate);
  protected readonly end = contentChild<ReorderRowEnd<T>>(ReorderRowEnd);
  protected readonly below = contentChild<ReorderRowBelow<T>>(ReorderRowBelow);
  private readonly pending = signal<readonly T[] | null>(null);
  /** Rows added after the first render enter with `wl-enter`; the first rows arrive with the page. A removed row fades (opacity only: the card clips). Instant under reduced motion. */
  protected readonly entering = signal<readonly string[]>([]);
  protected readonly dragFrom = signal<number | null>(null);
  protected readonly landing = signal<number | null>(null);
  protected readonly shown = computed(() => this.pending() ?? this.items());

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly document = inject(DOCUMENT);
  private readonly appRef = inject(ApplicationRef);
  /** This list's name for the reorder motion: its rows are named for a slide only while it runs here. */
  private readonly listName = `reorder-list-${++lists}`;
  protected readonly sliding = computed(() => reordering().has(this.listName));
  private readonly injector = inject(Injector);
  private readonly changes = inject(ChangeDetectorRef);
  /** The row that moved, and the button the person pressed (null for a drag). */
  private last: { id: string; name: string; press: Direction | null; focused: boolean } | null =
    null;
  private sentBusy = false;

  constructor() {
    afterNextRender(() => this.entering.set(['wl-enter']));
    // Settles a pending order once the page's command has run (busy on, then off), or when an answer replaced the items meanwhile.
    effect(() => {
      const busy = this.busy();
      const items = this.items();
      untracked(() => {
        if (busy) {
          this.sentBusy = true;
          return;
        }
        if (this.pending() === null || !this.sentBusy) return;
        this.sentBusy = false;
        this.settle(items);
      });
    });
  }

  protected moveLabel(item: T, direction: Direction): string {
    const name = this.nameOf()(item);
    return direction === 'up'
      ? $localize`Move ${name}:name: up`
      : $localize`Move ${name}:name: down`;
  }

  protected move(from: number, to: number, press: Direction | null): void {
    if (this.busy() || this.disabled() || from === to) return;
    const order = [...this.shown()];
    const [item] = order.splice(from, 1);
    if (item === undefined || to < 0 || to > order.length) return;
    order.splice(to, 0, item);
    this.last = {
      id: this.idOf()(item),
      name: this.nameOf()(item),
      press,
      focused: this.host.contains(this.document.activeElement),
    };
    this.slide(() => this.pending.set(order));
    this.moved.emit({ from, to });
  }

  /** A drop: where the row was picked up and where it landed. */
  protected drop(event: { previousIndex: number; currentIndex: number }): void {
    this.move(event.previousIndex, event.currentIndex, null);
  }

  /** The row becomes draggable only while the pointer holds its handle, so text in a row can still be selected and a drag never starts from a control. The browser's own drag (no library: CDK's drag and drop brought about 1.6 kB of rxjs schedulers into the initial bundle, measured); touch and the keyboard use Move up and Move down. */
  protected arm(event: PointerEvent): void {
    const row = (event.currentTarget as HTMLElement).closest('li');
    if (row && !this.busy() && !this.disabled()) row.draggable = true;
  }

  /** A press on the handle that did not become a drag. */
  protected disarm(event: PointerEvent): void {
    (event.currentTarget as HTMLElement).draggable = false;
  }

  protected dragStart(event: DragEvent, index: number): void {
    if (!(event.currentTarget as HTMLElement).draggable || this.busy()) {
      event.preventDefault();
      return;
    }
    event.dataTransfer?.setData('text/plain', String(index));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
    this.dragFrom.set(index);
  }

  protected dragOver(event: DragEvent, index: number): void {
    if (this.dragFrom() === null) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    this.landing.set(index);
  }

  protected dropOn(event: DragEvent, index: number): void {
    const from = this.dragFrom();
    if (from === null) return;
    event.preventDefault();
    this.dragFrom.set(null);
    this.landing.set(null);
    this.drop({ previousIndex: from, currentIndex: index });
  }

  protected dragEnd(event: DragEvent): void {
    (event.currentTarget as HTMLElement).draggable = false;
    this.dragFrom.set(null);
    this.landing.set(null);
  }

  private settle(items: readonly T[]): void {
    const pending = this.pending();
    const moved = this.last;
    if (!pending || !moved) return;
    const ids = (list: readonly T[]) => list.map(this.idOf()).join(' ');
    if (ids(items) === ids(pending)) {
      this.pending.set(null);
      const position = items.findIndex((item) => this.idOf()(item) === moved.id) + 1;
      announcePolitely(
        this.injector,
        $localize`${moved.name}:name: moved to position ${position}:position:.`,
      );
      afterNextRender(() => this.refocus(), { injector: this.injector });
    } else {
      this.slide(() => this.pending.set(null));
      announcePolitely(this.injector, $localize`${moved.name}:name: was not moved.`);
    }
  }

  /** Runs the change inside the reorder motion (`withReorderMotion`, design system 4.2 "reorder", plan 2A decision 39), so the moved row slides and the page around it stays still; instant under reduced motion. Focus is put back once the rows have moved (moving a row in the DOM drops the focus inside it): inside the transition's update, which the browser runs a frame later, or at once without one. */
  private slide(update: () => void): void {
    void withReorderMotion(
      () => {
        update();
        this.changes.detectChanges();
        this.refocus();
      },
      this.appRef,
      reducedMotion(),
      [this.listName],
    );
  }

  /** Once the rows are where they go, focus goes back to the pressed Move button of the moved row (a row moved in the page loses it), or to its other Move button when that one is gone; a drag leaves focus alone. Only when focus was in the list at the press, and is still in it or nowhere: a person who moved on keeps their place. */
  private refocus(): void {
    const moved = this.last;
    if (!moved?.press || !moved.focused) return;
    const active = this.document.activeElement;
    if (active && active !== this.document.body && !this.host.contains(active)) return;
    const row = [...this.host.querySelectorAll<HTMLElement>('li[data-id]')].find(
      (each) => each.dataset['id'] === moved.id,
    );
    const other = moved.press === 'up' ? 'down' : 'up';
    const target =
      row?.querySelector<HTMLElement>(`[data-move="${moved.press}"]`) ??
      row?.querySelector<HTMLElement>(`[data-move="${other}"]`);
    if (target && target !== this.document.activeElement) target.focus();
  }
}
