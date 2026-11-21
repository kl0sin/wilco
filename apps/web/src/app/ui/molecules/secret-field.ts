import { Component, ElementRef, Injector, inject, input, signal, viewChild } from '@angular/core';
import { announcePolitely } from '../atoms/announce';
import { CopyButton } from '../atoms/copy-button';
import { InputDirective } from '../atoms/input';

let fields = 0;

/** A secret shown once (controls mockup; docs/design/design-system.md 5.5 Secret field): its label, the whole value in a read-only mono text area that wraps (a native field, so it can be selected, copied and read like any other), described by `description` (the warning), and a Copy (`copyLabel`) beside it. When copying fails it selects the whole value in the field and says how to copy it by hand: the sentence only, never the value, which is never put in a label, a live region or the announcer. */
@Component({
  selector: 'app-secret-field',
  imports: [CopyButton, InputDirective],
  template: `
    <label class="wl-label" [for]="id">{{ label() }}</label>
    <div class="row">
      <textarea
        #field
        appInput
        mono
        readonly
        rows="1"
        spellcheck="false"
        [id]="id"
        [value]="value()"
        [attr.aria-describedby]="description() ? descriptionId : null"
      ></textarea>
      <app-copy-button
        [text]="value()"
        [label]="copyLabel()"
        (failed)="selectByHand()"
        (copied)="failed.set(false)"
      />
    </div>
    @if (description(); as description) {
      <span class="tw:sr-only" [id]="descriptionId">{{ description }}</span>
    }
    @if (failed()) {
      <p class="failed">{{ failedMessage() }}</p>
    }
  `,
  styles: `
    :host {
      --secret-basis: 420px;
      display: flex;
      flex-direction: column;
      gap: var(--space-6);
      min-inline-size: 0;
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: var(--space-12);
    }
    textarea {
      --input-pad: var(--space-14);
      flex: 1 1 var(--secret-basis);
      min-inline-size: 0;
      padding-block: var(--space-10);
      field-sizing: content;
    }
    textarea::selection {
      background: var(--selection);
    }
    .failed {
      margin: var(--space-2) 0 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: var(--fw-ui);
      color: var(--text);
    }
    @media (width < 640px) {
      textarea {
        flex-basis: 100%;
      }
    }
  `,
})
export class SecretField {
  readonly value = input.required<string>();
  /** "Token". */
  readonly label = input.required<string>();
  /** The warning the field is described by ("Copy your token now. It will not be shown again."); left out where a heading right before the field already says it. */
  readonly description = input<string>();
  /** Copy's name, starting with its visible word: "Copy token". */
  readonly copyLabel = input.required<string>();
  /** Shown and said when copying fails and the value is selected: "Copy did not work. The token is selected: press Ctrl+C or ⌘C." */
  readonly failedMessage = input.required<string>();
  protected readonly id = `wl-secret-${++fields}`;
  protected readonly descriptionId = `${this.id}-description`;
  protected readonly failed = signal(false);
  private readonly field = viewChild.required<ElementRef<HTMLTextAreaElement>>('field');
  private readonly injector = inject(Injector);

  protected selectByHand(): void {
    const field = this.field().nativeElement;
    field.focus();
    field.select();
    this.failed.set(true);
    announcePolitely(this.injector, this.failedMessage());
  }
}
