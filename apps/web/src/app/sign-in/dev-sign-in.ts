import { Component, booleanAttribute, input, output, signal, viewChild } from '@angular/core';
import { ButtonDirective } from '../ui/atoms/button';
import { Chip } from '../ui/atoms/chip';
import { InputDirective } from '../ui/atoms/input';
import { FormField } from '../ui/molecules/form-field';

let forms = 0;

/** The development sign-in (signin mockup): a framed form marked "Development only", email and name, and the warning that anyone can sign in as anyone. A blank field is asked for in its error line, as on new project; otherwise it sends what was typed and the page decides what happens. */
@Component({
  selector: 'app-dev-sign-in',
  imports: [ButtonDirective, Chip, InputDirective, FormField],
  template: `
    <form novalidate (submit)="send($event)" [attr.aria-labelledby]="headingId">
      <div class="top">
        <h2 class="wl-heading-small" [id]="headingId" i18n>Development sign-in</h2>
        <app-chip tone="warn" i18n>Development only</app-chip>
      </div>
      <app-form-field #emailField label="Email" i18n-label [error]="emailError()">
        <input
          appInput
          type="email"
          name="email"
          autocomplete="email"
          (input)="emailError.set('')"
        />
      </app-form-field>
      <app-form-field #nameField label="Name" i18n-label [error]="nameError()">
        <input appInput name="name" autocomplete="name" (input)="nameError.set('')" />
      </app-form-field>
      <button
        type="submit"
        appButton="ink"
        size="xl"
        block
        [busy]="busy()"
        busyLabel="Signing in…"
        i18n-busyLabel
        [disabled]="waiting()"
        i18n
      >
        Sign in
      </button>
      <p class="wl-hint" i18n>Anyone who can open this page can sign in as anyone.</p>
    </form>
  `,
  styles: `
    :host {
      display: block;
    }
    form {
      display: flex;
      flex-direction: column;
      gap: var(--space-14);
      padding: var(--space-18);
      border-radius: var(--radius-panel);
      box-shadow: var(--ring-frame);
    }
    .top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-8);
    }
    /* The mockup's 18 above the button and 6 under it. */
    button {
      margin-block-start: var(--space-4);
    }
    .wl-hint {
      margin-block-start: calc(var(--space-8) * -1);
    }
  `,
})
export class DevSignIn {
  /** This sign-in is on its way: the button says so and the form sends nothing more. */
  readonly busy = input(false, { transform: booleanAttribute });
  /** Another way in is on its way: the button waits, disabled. */
  readonly waiting = input(false, { transform: booleanAttribute });
  readonly submitted = output<{ email: string; name: string }>();
  protected readonly headingId = `wl-dev-sign-in-${++forms}`;
  private readonly emailField = viewChild.required<FormField>('emailField');
  private readonly nameField = viewChild.required<FormField>('nameField');
  protected readonly emailError = signal('');
  protected readonly nameError = signal('');

  /** Asks for a blank field in the form's own error lines (no browser bubble: `novalidate`) and moves to the first; the server judges the rest. */
  protected send(event: Event): void {
    event.preventDefault();
    if (this.busy()) return;
    const data = new FormData(event.target as HTMLFormElement);
    const email = String(data.get('email') ?? '');
    const name = String(data.get('name') ?? '');
    this.emailError.set(email.trim() ? '' : $localize`Enter your email address.`);
    this.nameError.set(name.trim() ? '' : $localize`Enter the name to show.`);
    if (this.emailError()) this.emailField().focus();
    else if (this.nameError()) this.nameField().focus();
    else this.submitted.emit({ email, name });
  }
}
