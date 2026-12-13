import { Component, input, linkedSignal, output, signal } from '@angular/core';

/**
 * The grip on the left edge of a part the person widens (the issue preview's pane, the board's open Done column; issue preview design, "The pane"): a `separator` across the part's height, named by its host's `aria-label`, its 4 × 36 handle shown in the focus ring on keyboard focus, while dragged and where the part sets `--grip-shown: 1` (on its hover). Dragged, it asks for the width it started at plus the way the pointer went left; ← and → ask for a step more or less (← widens: the edge goes left), Home and End for the least and the most. The part fits what it asks for to its limits and keeps it once a drag or a key is done (`settled`). Its place and hit width are the part's (`position`, `inset`, `inline-size` on the host); the width changes at once, never animated.
 */
@Component({
  selector: 'app-width-grip',
  host: {
    role: 'separator',
    tabindex: '0',
    'aria-orientation': 'vertical',
    '[attr.aria-valuemin]': 'min()',
    '[attr.aria-valuemax]': 'max()',
    '[attr.aria-valuenow]': 'value()',
    '[class.drag]': 'dragging()',
    '(pointerdown)': 'grab($event)',
    '(pointermove)': 'drag($event)',
    '(pointerup)': 'drop()',
    '(pointercancel)': 'drop()',
    '(keydown)': 'key($event)',
  },
  template: '',
  styles: `
    :host {
      cursor: col-resize;
      touch-action: none;
    }
    :host::after {
      content: '';
      position: absolute;
      inset-block-start: calc(50% - var(--space-18));
      inset-inline-start: calc(50% - var(--space-2));
      inline-size: var(--space-4);
      block-size: var(--space-36);
      border-radius: var(--space-2);
      background: var(--hairline2);
      opacity: var(--grip-shown, 0);
      transition: opacity var(--dur-fast);
    }
    :host(.drag)::after,
    :host(:focus-visible)::after {
      opacity: 1;
    }
    :host(:focus-visible) {
      outline: none;
    }
    /* Keyboard focus: the handle in --text inside the app's focus ring. */
    :host(:focus-visible)::after {
      background: var(--text);
      outline: var(--focus-ring);
      outline-offset: var(--focus-offset);
    }
  `,
})
export class WidthGrip {
  readonly value = input.required<number>();
  readonly min = input.required<number>();
  readonly max = input.required<number>();
  readonly step = input(16);
  /** The width asked for. */
  readonly wanted = output<number>();
  /** A drag or a key is done: the width now is the one to keep. */
  readonly settled = output<void>();
  protected readonly dragging = signal(false);
  /** The width last asked for within the limits, until the part answers: keys pressed faster than the page draws (a held key) each go a step from the one before. */
  private readonly now = linkedSignal(() => this.value());
  private from = { x: 0, width: 0 };

  protected grab(event: PointerEvent): void {
    if (event.button !== 0) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    this.from = { x: event.clientX, width: this.now() };
    this.dragging.set(true);
  }

  protected drag(event: PointerEvent): void {
    if (this.dragging()) this.wanted.emit(this.from.width + this.from.x - event.clientX);
  }

  protected drop(): void {
    if (!this.dragging()) return;
    this.dragging.set(false);
    this.settled.emit();
  }

  protected key(event: KeyboardEvent): void {
    const to =
      event.key === 'ArrowLeft'
        ? this.now() + this.step()
        : event.key === 'ArrowRight'
          ? this.now() - this.step()
          : event.key === 'Home'
            ? this.min()
            : event.key === 'End'
              ? this.max()
              : null;
    if (to === null) return;
    event.preventDefault();
    this.now.set(Math.min(this.max(), Math.max(this.min(), to)));
    this.wanted.emit(this.now());
    this.settled.emit();
  }
}
