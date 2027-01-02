import {
  Component,
  ElementRef,
  Injector,
  PendingTasks,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { portalHelloSchema } from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { trackPending } from '../api/pending';
import { SessionClient } from '../session/session.client';
import { ButtonDirective } from '../ui/atoms/button';
import { InputDirective } from '../ui/atoms/input';
import { FormField } from '../ui/molecules/form-field';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { LEAVE_APP, returnPath } from './sign-in-flow';
import { SignInFrame } from './sign-in-frame';

/** The page a team member's link opens (email sign-in design, "The link"; email-sign-in prototype, screens "link" and "join"): "Sign in to <Org>", the address and one button; a new person types a name too. The session starts only on its click, so a mail scanner that opens links cannot use one up. A used or expired link, or an address that may not sign in, goes back to the sign-in page with its state; signed in, the page the link names (`next`, a page of this app) or its start, as a fresh load. It opens whoever is signed in here already: the link may be another person's. */
@Component({
  selector: 'app-link-page',
  imports: [ButtonDirective, FormField, InputDirective, PageHeader, PageState, SignInFrame],
  template: `
    <app-sign-in-frame [busy]="busy()">
      @if (organisation(); as org) {
        @if (joins()) {
          <app-page-header heading="Join {{ org }}" i18n-heading>
            @if (address) {
              <p lead i18n>
                You sign in as <b>{{ address }}</b>
              </p>
            }
          </app-page-header>
        } @else {
          <app-page-header heading="Sign in to {{ org }}" i18n-heading>
            @if (address) {
              <p lead i18n>
                As <b>{{ address }}</b>
              </p>
            }
          </app-page-header>
        }
        @if (failed()) {
          <p class="wl-error failed" role="alert" i18n>
            Could not sign in. Check your connection and try again.
          </p>
        }
        <form novalidate (submit)="signIn($event)">
          @if (joins()) {
            <app-form-field label="Your name" i18n-label [error]="error()">
              <input
                #name
                appInput
                name="name"
                autocomplete="name"
                maxlength="100"
                (input)="error.set('')"
              />
            </app-form-field>
          }
          <button
            type="submit"
            appButton="ink"
            size="xl"
            block
            [busy]="busy()"
            busyLabel="Signing in…"
            i18n-busyLabel
          >
            @if (joins()) {
              <ng-container i18n>Join</ng-container>
            } @else {
              <ng-container i18n>Sign in</ng-container>
            }
          </button>
        </form>
      } @else if (helloFailed()) {
        <app-page-state
          kind="failed"
          heading="Sign in"
          i18n-heading
          message="The sign-in page could not be loaded."
          i18n-message
          (retry)="loadHello()"
        />
      } @else {
        <app-page-state kind="loading" message="Loading the sign-in…" i18n-message />
      }
    </app-sign-in-frame>
  `,
  styles: `
    b {
      color: var(--text);
      font-weight: var(--fw-semibold);
      overflow-wrap: anywhere;
    }
    form {
      display: flex;
      flex-direction: column;
      gap: var(--space-16);
      margin-block-start: var(--space-24);
    }
    .failed {
      margin-block-start: var(--space-16);
    }
  `,
})
export class LinkPage {
  private readonly api = inject(ApiClient);
  private readonly client = inject(SessionClient);
  private readonly tasks = inject(PendingTasks);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly leave = inject(LEAVE_APP);
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;
  private readonly token = this.query.get('token') ?? '';
  private readonly next = returnPath(this.query.get('next'));
  private readonly field = viewChild(FormField);
  private readonly name = viewChild<ElementRef<HTMLInputElement>>('name');
  protected readonly address = this.query.get('as');
  /** Nobody is stored under the address yet: the mail's link says so (`new`), or the server does. */
  protected readonly joins = signal(this.query.has('new'));
  protected readonly organisation = signal<string | null>(null);
  protected readonly helloFailed = signal(false);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  protected readonly error = signal('');

  constructor() {
    void this.loadHello();
  }

  protected loadHello(): Promise<void> {
    this.helloFailed.set(false);
    return trackPending(this.tasks, async () => {
      const answer = await this.api.get('/portal/hello', portalHelloSchema);
      if (answer.ok) this.organisation.set(answer.data.organisation);
      else this.helloFailed.set(true);
    });
  }

  protected async signIn(event: Event): Promise<void> {
    event.preventDefault();
    if (this.busy()) return;
    const name = this.name()?.nativeElement.value.trim();
    if (this.joins() && !name) return this.askName();
    this.busy.set(true);
    this.failed.set(false);
    const result = await trackPending(this.tasks, () =>
      this.client.linkSignIn(this.token || '-', this.address, name),
    );
    if (result === 'ok') return this.leave(this.next);
    this.busy.set(false);
    if (result === 'name_required') {
      this.joins.set(true);
      return this.askName();
    }
    if (result === 'failed') return this.failed.set(true);
    await this.router.navigate(['/sign-in'], {
      queryParams: {
        ...(result === 'off' ? {} : { state: result === 'link_expired' ? 'expired' : 'blocked' }),
        ...(this.address && result === 'link_expired' ? { as: this.address } : {}),
        ...(this.next === '/' ? {} : { next: this.next }),
      },
      replaceUrl: true,
    });
  }

  private askName(): void {
    this.error.set($localize`Type your name.`);
    afterNextRender(() => this.field()?.focus(), { injector: this.injector });
  }
}
