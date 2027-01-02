import {
  Component,
  ElementRef,
  booleanAttribute,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { ButtonDirective } from '../ui/atoms/button';
import { InputDirective } from '../ui/atoms/input';
import { FormField } from '../ui/molecules/form-field';

/** The same rule as the portal's sign-in. */
const ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** "Email me a link" (email-sign-in prototype, look A): one address and one button. Something that is not an address is said under the field; the page sends the rest. */
@Component({
  selector: 'app-link-form',
  imports: [ButtonDirective, FormField, InputDirective],
  template: `
    <form novalidate (submit)="send($event)">
      <app-form-field #field label="Email" i18n-label [error]="error()">
        <input
          #email
          appInput
          type="email"
          name="email"
          autocomplete="email"
          spellcheck="false"
          [value]="address()"
          (input)="error.set('')"
        />
      </app-form-field>
      <button
        type="submit"
        appButton="ink"
        size="xl"
        block
        [busy]="busy()"
        busyLabel="Sending the link…"
        i18n-busyLabel
        [disabled]="waiting()"
        i18n
      >
        Email me a link
      </button>
    </form>
  `,
  styles: `
    :host {
      display: block;
    }
    form {
      display: flex;
      flex-direction: column;
      gap: var(--space-16);
    }
  `,
})
export class LinkForm {
  /** What the field starts with: an expired link's address, so a new one is one click away. */
  readonly address = input('');
  readonly busy = input(false, { transform: booleanAttribute });
  /** Another way in is on its way: the button waits, disabled. */
  readonly waiting = input(false, { transform: booleanAttribute });
  readonly submitted = output<string>();
  protected readonly error = signal('');
  private readonly field = viewChild.required(FormField);
  private readonly email = viewChild.required<ElementRef<HTMLInputElement>>('email');

  protected send(event: Event): void {
    event.preventDefault();
    if (this.busy() || this.waiting()) return;
    const email = this.email().nativeElement.value.trim();
    if (ADDRESS.test(email)) return this.submitted.emit(email);
    this.error.set($localize`Type an email address.`);
    this.field().focus();
  }
}
