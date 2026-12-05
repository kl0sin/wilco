import { Clipboard } from '@angular/cdk/clipboard';
import {
  Component,
  Injector,
  booleanAttribute,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { announcePolitely } from './announce';
import { ButtonDirective } from './button';
import { Icon } from './icon';
import { Enter } from './enter-leave';

/** `xl` sits beside a 40 px field (the secret), `md` beside a 32 px pill (the issue page's copy line), `sm` in a code block's bar. */
export type CopyButtonSize = 'sm' | 'md' | 'xl';

/** Copies a text and says so (controls mockup): the one home of the inline "Copied" confirmation (docs/design/design-system.md 4.2). It copies through CDK's Clipboard, which needs no secure context; the text is never rendered, put in an attribute or announced. After a copy, "Copied" (a check in --chip-ok, the word in --text) enters beside the button, on the side away from the edge (`confirm`), and is said politely; the next copy shows it again. When the copy does not work, nothing is said here and `failed` fires (and `copied` when it does), so the part around it selects the text for the person and says how to copy it by hand. */
@Component({
  selector: 'app-copy-button',
  imports: [Enter, ButtonDirective, Icon],
  host: { '[attr.data-confirm]': 'confirm()' },
  template: `
    <button
      type="button"
      [appButton]="quiet() ? 'ghost' : 'line'"
      [size]="size()"
      [unavailable]="unavailable()"
      [attr.aria-label]="kind() === 'named' ? null : label()"
      (click)="copy()"
    >
      @if (kind() === 'link') {
        <app-icon name="link" /><span i18n>Copy link</span>
      } @else if (kind() === 'named') {
        <app-icon name="copy" /><span>{{ label() }}</span>
      } @else {
        <app-icon name="copy" /><span i18n>Copy</span>
      }
    </button>
    @for (copy of copies(); track copy) {
      <span class="copied" [appEnter]="'wl-enter'"
        ><app-icon name="check" /><span i18n>Copied</span></span
      >
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: var(--space-10);
    }
    :host([data-confirm='start']) {
      flex-direction: row-reverse;
    }
    button {
      --button-gap: var(--space-6);
    }
    .copied {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: var(--fw-semibold);
      color: var(--text);
      white-space: nowrap;
    }
    .copied app-icon {
      color: var(--chip-ok);
    }
  `,
})
export class CopyButton {
  /** What is copied; never shown, never said. */
  readonly text = input.required<string>();
  /** The button's name, which starts with its visible word: "Copy token", "Copy Claude Code command". */
  readonly label = input.required<string>();
  readonly size = input<CopyButtonSize>('xl');
  /** Where "Copied" appears: after the button (`end`, beside a field) or before it (`start`, at the end of a bar), so the button never moves. */
  readonly confirm = input<'start' | 'end'>('end');
  /** What it copies, in its word and icon: `copy` ("Copy", a secret or a command), `link` ("Copy link", an address), `named` (its label is its words: "Copy line for assistant"). */
  readonly kind = input<'copy' | 'link' | 'named'>('copy');
  /** The ghost look, for a quiet action beside others (the issue page's copy line: never the accent, plan P2B decision 22). */
  readonly quiet = input(false, { transform: booleanAttribute });
  /** Not to be pressed now (the button atom's `unavailable`: faded, its click swallowed, focus kept). */
  readonly unavailable = input(false);
  readonly failed = output<void>();
  /** A copy worked: the part around it takes its failure line away. */
  readonly copied = output<void>();
  private readonly clipboard = inject(Clipboard);
  private readonly injector = inject(Injector);
  /** The copy that "Copied" belongs to, as a one-item list so a new copy renders a new element (it enters, and is said, again). */
  protected readonly copies = signal<readonly number[]>([]);
  private count = 0;

  protected copy(): void {
    if (!this.clipboard.copy(this.text())) {
      this.copies.set([]);
      this.failed.emit();
      return;
    }
    this.copies.set([++this.count]);
    this.copied.emit();
    announcePolitely(this.injector, $localize`Copied`);
  }
}
