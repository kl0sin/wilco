import { CdkTrapFocus } from '@angular/cdk/a11y';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { ButtonDirective } from '../ui/atoms/button';
import { InputDirective } from '../ui/atoms/input';
import { FormField } from '../ui/molecules/form-field';
import { SAFE_HREF } from './description-schema';

const HINT = $localize`Web and mail addresses. Enter to apply, Esc to close.`;
const REFUSED = $localize`Only web, mail and same-site addresses can be links.`;

/** An address as typed: one without a scheme becomes https (or mailto for an email address); null when it is not one a link may keep (`javascript:`, `data:` and the like). */
export function linkAddress(typed: string): string | null {
  let href = typed.trim();
  if (!href) return '';
  if (!/^[a-z][a-z0-9+.-]*:|^[#/.]/i.test(href))
    href = (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(href) ? 'mailto:' : 'https://') + href;
  return SAFE_HREF.test(href) ? href : null;
}

/** The link popover of the description editor (prototype.html): the address field (a form field: its hint says what may be a link, its error why this one may not) with Remove link for a link already there and Add (Update for one already there). A small dialog: focus starts in the field and stays inside it with Tab; Enter applies, Escape closes, and both put the caret back in the text (`closed` with true). */
@Component({
  selector: 'app-description-link',
  imports: [ButtonDirective, CdkTrapFocus, FormField, InputDirective],
  template: `
    <div
      class="wl-menu-panel pop"
      role="dialog"
      aria-label="Link"
      i18n-aria-label
      cdkTrapFocus
      (keydown)="key($event)"
      (focusout)="left($event)"
    >
      <app-form-field
        #address
        label="Address"
        i18n-label
        hideLabel
        [hint]="hint"
        [error]="refused() ? refusedText : null"
      >
        <input
          #field
          appInput
          type="text"
          [attr.inputmode]="'url'"
          autocomplete="off"
          placeholder="Paste or type an address"
          i18n-placeholder
          [value]="href()"
          (input)="refused.set(false)"
        />
      </app-form-field>
      <div class="actions">
        @if (href()) {
          <button type="button" appButton="ghost" size="md" (click)="removed.emit()" i18n>
            Remove link
          </button>
        }
        <button type="button" appButton="ink" size="md" (click)="apply()">
          @if (href()) {
            <ng-container i18n>Update</ng-container>
          } @else {
            <ng-container i18n>Add</ng-container>
          }
        </button>
      </div>
    </div>
  `,
  styles: `
    .pop {
      --menu-min-width: 0;
      --link-pop: 320px;
      inline-size: var(--link-pop);
      max-inline-size: calc(100vw - 2 * var(--space-16));
      gap: var(--space-8);
    }
    input {
      --input-height: var(--control-md);
      --input-pad: var(--space-10);
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      gap: var(--space-6);
    }
  `,
})
export class DescriptionLink {
  /** The address of the link at the caret, '' for a new one. */
  readonly href = input('');
  readonly applied = output<string>();
  readonly removed = output();
  /** True: give the caret back to the text. */
  readonly closed = output<boolean>();
  protected readonly refused = signal(false);
  private readonly injector = inject(Injector);
  protected readonly hint = HINT;
  protected readonly refusedText = REFUSED;
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
  private readonly address = viewChild.required<FormField>('address');

  constructor() {
    afterNextRender(() => {
      this.field().nativeElement.focus();
      this.field().nativeElement.select();
    });
  }

  protected apply(): void {
    const href = linkAddress(this.field().nativeElement.value);
    if (href === null) {
      this.refused.set(true);
      // The field has focus: its error is said politely (FormField.focus).
      afterNextRender(() => this.address().focus(), { injector: this.injector });
    } else if (href === '') this.closed.emit(true);
    else this.applied.emit(href);
  }

  protected key(event: KeyboardEvent): void {
    if (event.key === 'Enter' && (event.target as Element).matches('input')) {
      event.preventDefault();
      this.apply();
    } else if (event.key === 'Escape') {
      // Only the popover closes: not the dialog or the editor around it.
      event.preventDefault();
      event.stopPropagation();
      this.closed.emit(true);
    }
  }

  /** Focus went somewhere else on the page: the popover goes, the caret stays where focus went. */
  protected left(event: FocusEvent): void {
    const to = event.relatedTarget as Element | null;
    // Tab past either end lands on the focus trap's anchor, which sends focus round: that is staying.
    if (to?.classList?.contains('cdk-focus-trap-anchor')) return;
    if (to && !(event.currentTarget as Element).contains(to)) this.closed.emit(false);
  }
}
