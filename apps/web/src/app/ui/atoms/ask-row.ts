import { Clipboard } from '@angular/cdk/clipboard';
import { Component, Injector, inject, input, model } from '@angular/core';
import { announcePolitely } from './announce';
import { Icon } from './icon';

/** A prompt to copy for the person's assistant (connect-done prototype, take A; the empty states' "Or ask your assistant"): the whole row is one button, the prompt in quotes and Copy at its end. After a copy it says "Copied" in place, keeps focus and says politely what to do with it; `copied` is a model, so a list of rows keeps one "Copied" at a time. Its hover veil reaches 8 px past the words on both sides, so the words line up with the text around it. */
@Component({
  selector: 'app-ask-row',
  imports: [Icon],
  template: `
    <button type="button" class="ask" [class.copied]="copied()" (click)="copy()">
      <span class="q">“{{ text() }}”</span>
      <span class="cp">
        @if (copied()) {
          <app-icon name="check" /><span i18n>Copied</span>
        } @else {
          <app-icon name="copy" /><span i18n>Copy</span>
        }
      </span>
    </button>
  `,
  styles: `
    :host {
      display: block;
    }
    .ask {
      box-sizing: border-box;
      display: flex;
      align-items: center;
      gap: var(--space-12);
      inline-size: calc(100% + 2 * var(--space-8));
      min-block-size: var(--control-xl);
      margin-inline: calc(var(--space-8) * -1);
      padding: var(--space-8);
      border: 0;
      border-radius: var(--radius-md);
      background: none;
      color: var(--text);
      font: inherit;
      text-align: start;
      cursor: pointer;
      transition: var(--transition-colors), var(--transition-press);
    }
    .q {
      flex: 1;
    }
    .cp {
      display: inline-flex;
      align-items: center;
      gap: var(--space-4);
      color: var(--text3);
      font-size: var(--fs-small);
      font-weight: var(--fw-semibold);
    }
    /* As CopyButton's "Copied": the check in --chip-ok, the word in the text colour (green small text falls under 4.5:1 on the hover veil). */
    .copied .cp {
      color: var(--text);
    }
    .copied .cp app-icon {
      color: var(--chip-ok);
    }
    @media (hover: hover) {
      .ask:hover {
        background: var(--hover-veil);
      }
      .ask:hover .cp {
        color: var(--text);
      }
    }
    .ask:active {
      transform: scale(var(--press-scale));
    }
  `,
})
export class AskRow {
  /** The prompt, copied as it is shown (without the quotes). */
  readonly text = input.required<string>();
  /** This row says "Copied". */
  readonly copied = model(false);
  private readonly clipboard = inject(Clipboard);
  private readonly injector = inject(Injector);

  protected copy(): void {
    if (!this.clipboard.copy(this.text())) return;
    this.copied.set(true);
    announcePolitely(this.injector, $localize`Copied. Paste it in your assistant.`);
  }
}
