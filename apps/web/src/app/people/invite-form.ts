import { Component, ElementRef, computed, input, output, signal, viewChild } from '@angular/core';
import {
  createInvitationSchema,
  type CreateInvitation,
  type OrganisationRole,
} from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { InputDirective } from '../ui/atoms/input';
import { FormField } from '../ui/molecules/form-field';
import { Select, type SelectOption } from '../ui/molecules/select';
import { ROLE_NAMES } from './role-names';

/** People's Invite line (sign-in invitations design, "The People page", option A): one line under the header, no box: Google address (Email where wilco mails the invitation, `mail`), Role, Invite and Cancel, and the sentence under them. `focus()` puts the caret in the address; Cancel or Escape emits `dismiss`. A refusal (`refusal`, or an address that is not one) shows under the address and the line keeps what was typed. It sends nothing itself: `invite` carries the trimmed address and the role. */
@Component({
  selector: 'app-invite-form',
  imports: [ButtonDirective, FormField, InputDirective, Select],
  template: `
    <form
      novalidate
      aria-label="Invite someone"
      i18n-aria-label
      (submit)="send($event)"
      (keydown.escape)="dismiss.emit()"
    >
      <div class="line">
        <app-form-field #field class="address" [label]="words().label" [error]="error()">
          <input
            #address
            appInput
            type="email"
            name="email"
            autocomplete="off"
            spellcheck="false"
            [placeholder]="words().example"
            [value]="email()"
            (input)="email.set($any($event.target).value)"
          />
        </app-form-field>
        <app-form-field class="role" label="Role" i18n-label>
          <app-select class="role-select" [options]="roleOptions()" [(value)]="role" />
        </app-form-field>
        <div class="buttons">
          <button
            type="submit"
            appButton="ink"
            size="xl"
            [busy]="busy()"
            busyLabel="Inviting…"
            i18n-busyLabel
            i18n
          >
            Invite
          </button>
          <button type="button" appButton="ghost" size="xl" (click)="dismiss.emit()" i18n>
            Cancel
          </button>
        </div>
      </div>
      @if (mail()) {
        <p class="wl-hint" i18n>wilco emails them an invitation. They join with this role.</p>
      } @else {
        <p class="wl-hint" i18n>
          They sign in with Google on this address and join with this role. wilco sends no email:
          tell them yourself.
        </p>
      }
    </form>
  `,
  styles: `
    :host {
      --invite-address: 320px;
      --invite-role: 160px;
      display: block;
      flex-basis: 100%;
      margin-block-end: var(--space-8);
    }
    .line {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: var(--space-12);
    }
    .address {
      flex: 0 1 var(--invite-address);
    }
    .role-select {
      --select-width: var(--invite-role);
    }
    /* The buttons stand on the fields' line, under nothing: as far down as a field's label and its gap. */
    .buttons {
      display: flex;
      gap: var(--space-8);
      padding-block-start: calc(var(--lh-body) + var(--space-6));
    }
    p {
      margin-block-start: var(--space-8);
    }
    @media (width < 640px) {
      .address {
        flex-basis: 100%;
      }
    }
  `,
})
export class InviteForm {
  /** The roles the viewer may give, in the menu's order. */
  readonly roles = input.required<readonly OrganisationRole[]>();
  /** Why the server refused the last address, as a sentence. */
  readonly refusal = input<string | null>(null);
  /** The server mails the invitation, and any address may join (the team's sign-in by email is on). */
  readonly mail = input(false);
  /** An invitation is on its way. */
  readonly busy = input(false);
  readonly invite = output<CreateInvitation>();
  readonly dismiss = output<void>();

  protected readonly email = signal('');
  protected readonly role = signal<OrganisationRole>('Member');
  private readonly invalid = signal(false);
  protected readonly error = computed(() =>
    this.invalid()
      ? $localize`Enter an address such as ${this.words().example}:example:.`
      : this.refusal(),
  );
  protected readonly words = computed(() =>
    this.mail()
      ? { label: $localize`Email`, example: 'name@example.com' }
      : { label: $localize`Google address`, example: 'name@gmail.com' },
  );
  protected readonly roleOptions = computed<readonly SelectOption<OrganisationRole>[]>(() =>
    this.roles().map((value) => ({ value, label: ROLE_NAMES[value] })),
  );
  private readonly field = viewChild.required(FormField);
  private readonly address = viewChild.required<ElementRef<HTMLInputElement>>('address');

  /** Where the line starts: the page calls it when the line opens. */
  focus(): void {
    this.address().nativeElement.focus();
  }

  /** The refusal just set is read on the address, which keeps what was typed. */
  refused(): void {
    this.field().focus();
  }

  protected send(event: Event): void {
    event.preventDefault();
    if (this.busy()) return;
    const body = { email: this.email().trim(), role: this.role() };
    const valid = createInvitationSchema.safeParse(body).success;
    this.invalid.set(!valid);
    if (!valid) {
      this.field().focus();
      return;
    }
    this.invite.emit(body);
  }
}
