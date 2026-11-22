import {
  DestroyRef,
  Directive,
  ElementRef,
  Injector,
  booleanAttribute,
  effect,
  inject,
  input,
} from '@angular/core';
import { announcePolitely } from './announce';

/** `danger` is a line button whose words are in the danger colour (Revoke): the verb says what happens, the colour only repeats it. */
export type ButtonVariant = 'accent' | 'ink' | 'line' | 'ghost' | 'danger';
/** 28, 32, 36 and 40 px (`--control-sm`, `--control-md`, `--control-lg`, `--control-xl`); `sm` is the segmented tab and the copy button inside a code block. */
export type ButtonSize = 'sm' | 'md' | 'lg' | 'xl';

/** How long a wait lasts before the spinner shows and the busy label is announced; the same as `--delay-busy`. */
export const BUSY_DELAY_MS = 300;

/** The one button look, on a native `button` or `a` that stays itself (type, form submit, routerLink, menu trigger). Its CSS is `button.css`; a parent changes its geometry only through the public tokens `--button-height` and `--button-pad`. While `busy`, the element keeps focus and its label in the accessible name, says so with `aria-busy` and `aria-disabled`, swallows every click (which also cancels the implicit submit of Enter in another field of its form), and after the wait has lasted shows a spinner and announces `busyLabel` politely. A disabled link is not a thing: render text. */
@Directive({
  selector: 'button[appButton], a[appButton]',
  host: {
    class: 'wl-btn',
    '[class.wl-btn--accent]': "variant() === 'accent'",
    '[class.wl-btn--ink]': "variant() === 'ink'",
    '[class.wl-btn--line]': "variant() === 'line'",
    '[class.wl-btn--ghost]': "variant() === 'ghost'",
    '[class.wl-btn--danger]': "variant() === 'danger'",
    '[class.wl-btn--sm]': "size() === 'sm'",
    '[class.wl-btn--md]': "size() === 'md'",
    '[class.wl-btn--xl]': "size() === 'xl'",
    '[class.wl-btn--block]': 'block()',
    '[attr.aria-busy]': "busy() ? 'true' : null",
    '[attr.aria-disabled]': "busy() || unavailable() ? 'true' : null",
    '[attr.aria-describedby]': 'describedBy()',
  },
})
export class ButtonDirective {
  /** A bare `appButton` is the line button. */
  readonly variant = input<ButtonVariant, ButtonVariant | ''>('line', {
    alias: 'appButton',
    transform: (value) => value || 'line',
  });
  readonly size = input<ButtonSize>('lg');
  readonly block = input(false, { transform: booleanAttribute });
  readonly busy = input(false);
  readonly busyLabel = input<string>();
  /** Not to be pressed now, but kept in the tab order with its focus: `aria-disabled`, faded, clicks swallowed, as busy does without the spinner (the save bar's Save after a save, a Move button while a move is on its way). A native `disabled` takes focus away; this does not. */
  readonly unavailable = input(false);
  /** The id of the words that say why it is unavailable, shown beside it ("Save or discard your changes first."): the atom wires the description, so a page never writes it by hand (token-test rule 9). */
  readonly describedBy = input<string | null>(null);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    // In the capture phase, so it runs before any (click) on the same element and before routerLink.
    const swallow = (event: Event) => {
      if (!this.busy() && !this.unavailable()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    host.addEventListener('click', swallow, { capture: true });
    let destroyed = false;
    inject(DestroyRef).onDestroy(() => {
      destroyed = true;
      host.removeEventListener('click', swallow, { capture: true });
    });

    // aria-busy is not reliably announced, and a frozen reduced-motion spinner says nothing: the label carries the words.
    const injector = inject(Injector);
    effect((onCleanup) => {
      const label = this.busyLabel();
      if (!this.busy() || !label) return;
      const timer = setTimeout(
        () => announcePolitely(injector, label, () => !destroyed && this.busy()),
        BUSY_DELAY_MS,
      );
      onCleanup(() => clearTimeout(timer));
    });
  }
}
