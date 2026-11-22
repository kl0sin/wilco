import { Component, inject, input, output } from '@angular/core';
import { FIELD_CONTEXT } from './field-context';

/** A toggle (docs/design/design-system.md 5.5 Switch, settings-controls frame 01): a native button with `role="switch"` and `aria-checked`, a 36 × 20 track and a thumb drawn from tokens (off: the track fill with the control ring and a quiet thumb at the start; on: the radio dot's colour with a card thumb at the end), so the state never rests on colour alone. Its name is the setting, never the state: the page names it with `labelledBy` (the id of the words beside it), or puts it in `app-form-field`, whose label names it (a button is labelable) and whose hint describes it, the reason it is disabled. One-way: it shows `checked` and asks for the other state through `toggled`; it never changes itself, so a refused save leaves it showing what is stored. While `busy` it keeps its state and its focus, says so with `aria-busy` and `aria-disabled`, ignores clicks and turns its thumb. An element around the button rather than a directive on it, so its look travels with the lazy chunk that uses it instead of the global styles. */
@Component({
  selector: 'app-switch',
  template: `
    <button
      type="button"
      role="switch"
      class="wl-switch"
      [attr.id]="field?.id ?? null"
      [attr.aria-labelledby]="labelledBy() ?? null"
      [attr.aria-describedby]="field?.describedBy() ?? describedBy()"
      [attr.aria-checked]="checked()"
      [attr.aria-busy]="busy() ? 'true' : null"
      [attr.aria-disabled]="busy() || disabled() ? 'true' : null"
      (click)="ask()"
    >
      <span class="track" aria-hidden="true"><span class="thumb"></span></span>
    </button>
  `,
  styles: `
    :host {
      --switch-w: 36px;
      --switch-h: 20px;
      --switch-thumb: 14px;
      --switch-inset: 3px;
      --switch-travel: calc(var(--switch-w) - var(--switch-thumb) - 2 * var(--switch-inset));
      display: inline-flex;
      flex-shrink: 0;
    }
    button {
      display: inline-flex;
      align-items: center;
      min-block-size: var(--control-sm);
      padding: 0;
      border: 0;
      border-radius: var(--radius-pill);
      background: none;
      cursor: pointer;
    }
    .track {
      position: relative;
      display: block;
      inline-size: var(--switch-w);
      block-size: var(--switch-h);
      border-radius: var(--radius-pill);
      background: var(--strip-track);
      box-shadow: var(--ring-control);
      transition: var(--transition-colors);
    }
    .thumb {
      position: absolute;
      inset-block-start: var(--switch-inset);
      inset-inline-start: var(--switch-inset);
      box-sizing: border-box;
      inline-size: var(--switch-thumb);
      block-size: var(--switch-thumb);
      border-radius: var(--radius-round);
      background: var(--text3);
      transition: transform var(--dur-fast) var(--curve-out);
    }
    [aria-checked='true'] .track {
      background: var(--select-dot);
      box-shadow: none;
    }
    [aria-checked='true'] .thumb {
      background: var(--card);
      transform: translateX(var(--switch-travel));
    }
    /* The thumb travels toward the inline end, which is the left in a right-to-left page. */
    [aria-checked='true']:dir(rtl) .thumb {
      transform: translateX(calc(-1 * var(--switch-travel)));
    }
    [aria-disabled='true'] {
      cursor: not-allowed;
    }
    [aria-disabled='true']:not([aria-busy='true']) {
      opacity: 0.5;
    }
    /* Busy: the thumb becomes a ring that turns once the wait has lasted (settings-controls frame 01). */
    [aria-busy='true'] .thumb {
      border: var(--space-2) solid currentColor;
      border-inline-end-color: transparent;
      background: none;
      color: var(--text3);
      animation: wl-spin var(--dur-spin) linear var(--delay-busy) infinite;
    }
    [aria-busy='true'][aria-checked='true'] .thumb {
      color: var(--card);
    }
    @media (prefers-reduced-motion: reduce) {
      [aria-busy='true'] .thumb {
        animation: none;
      }
    }
    /* Windows contrast themes drop the fills: the track keeps an edge and the thumb its shape. */
    @media (forced-colors: active) {
      .track {
        --forced-edge: 1px;
        border: var(--forced-edge) solid;
      }
      .thumb {
        background: CanvasText;
      }
    }
  `,
})
export class Switch {
  readonly checked = input(false);
  readonly busy = input(false);
  /** `aria-disabled`, still focusable, so the reason its field gives is heard (settings-controls frame 01). */
  readonly disabled = input(false);
  /** The id of the words that name it, outside a form field. */
  readonly labelledBy = input<string | null>(null);
  /** The id of the words that describe it, outside a form field (Required's "Asked when someone clears it…", said in the section's lead). */
  readonly describedBy = input<string | null>(null);
  /** The state asked for: the other one. */
  readonly toggled = output<boolean>();

  protected readonly field = inject(FIELD_CONTEXT, { optional: true });

  protected ask(): void {
    if (!this.busy() && !this.disabled()) this.toggled.emit(!this.checked());
  }
}
