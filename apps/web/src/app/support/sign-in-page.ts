import {
  Component,
  ElementRef,
  Injector,
  PendingTasks,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { portalHelloSchema, type PortalHello } from '@wilco/contracts';
import { trackPending } from '../api/pending';
import { ButtonDirective } from '../ui/atoms/button';
import { InputDirective } from '../ui/atoms/input';
import { LinkDirective } from '../ui/atoms/link';
import { FormField } from '../ui/molecules/form-field';
import { PageState } from '../ui/molecules/page-state';
import { AuthFrame } from './auth-frame';
import { PortalClient } from './portal.client';
import { possessive } from './portal-marks';

/** What the page shows: the form, the form after an expired link (`?state=expired`), "Check your email" after sending, or an address that may not sign in (`?state=blocked`). */
export type SignInState = 'form' | 'expired' | 'sent' | 'blocked';

const ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A page of the portal to come back to, or none (the portal's start). The API keeps only these too. */
export const portalNext = (next: string | null): string | null =>
  next !== null && /^\/support(\/[^/\\]|$|\?)/.test(next) ? next : null;

/** The portal's sign-in (Customer Service design, "Sign-in for customers"; customer-service prototype screen 1): an email field and "Send me a link"; on an install without mail, which sends no link, a sentence that says so instead. The answer is the same whatever the address: a link is on its way if it may use the support. The link opens `/support/sign-in/link`, which sends an expired link or an address that may not sign in back here with its state. `next` (a portal page) is kept through the form and the link. */
@Component({
  selector: 'app-portal-sign-in-page',
  imports: [AuthFrame, ButtonDirective, FormField, InputDirective, LinkDirective, PageState],
  template: `
    @if (hello(); as hello) {
      @let org = hello.organisation;
      <app-auth-frame [organisation]="org" [teamMail]="!!hello.teamMail">
        @switch (state()) {
          @case ('sent') {
            <h1 class="wl-page-title" tabindex="-1" #heading i18n>Check your email</h1>
            <p i18n>
              If <b>{{ sentTo() }}</b> may use {{ possessive(org) }} support, a link is on its way.
              It works once, for 15 minutes.
            </p>
            <p i18n>
              Nothing after a few minutes? Look in spam. Still nothing? Your address may not be on
              the list yet: ask your contact at {{ org }} to add it.
            </p>
            <div>
              <button type="button" appLink (click)="again()" i18n>Use another address</button>
            </div>
          }
          @case ('blocked') {
            <h1 class="wl-page-title" tabindex="-1" #heading i18n>This address cannot sign in</h1>
            <p i18n>Ask your contact at {{ org }} to let you in again.</p>
            <div>
              <button type="button" appLink (click)="again()" i18n>Use another address</button>
            </div>
          }
          @default {
            @if (state() === 'expired') {
              <h1 class="wl-page-title" tabindex="-1" #heading i18n>This link has expired</h1>
              @if (hello.mail) {
                <p i18n>A link works once, for 15 minutes. Send yourself a new one.</p>
              }
            } @else {
              <h1 class="wl-page-title" tabindex="-1" #heading i18n>Sign in</h1>
              @if (hello.mail) {
                <p i18n>Type your work address. We email you a link to sign in. No password.</p>
              }
            }
            @if (!hello.mail) {
              <!-- An install without mail sends no link (auth.ts, sendPortalLink): no promise of one, and no form to ask for it (minors round 3); after an expired link, no new one (review-phone minor 6). -->
              @if (state() === 'expired') {
                <p i18n>We cannot email you a new link. Ask your contact at {{ org }}.</p>
              } @else {
                <p i18n>We cannot email you a link yet. Ask your contact at {{ org }}.</p>
              }
            } @else {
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
                    (input)="error.set(null)"
                  />
                </app-form-field>
                @if (failed()) {
                  <p class="wl-error" role="alert" i18n>
                    The link could not be sent. Check your connection and try again.
                  </p>
                }
                <button
                  type="submit"
                  appButton="ink"
                  size="xl"
                  block
                  [busy]="busy()"
                  busyLabel="Sending the link…"
                  i18n-busyLabel
                  i18n
                >
                  Send me a link
                </button>
              </form>
            }
          }
        }
      </app-auth-frame>
    } @else if (helloFailed()) {
      <div class="alone">
        <app-page-state
          kind="failed"
          heading="Sign in"
          i18n-heading
          message="The sign-in page could not be loaded."
          i18n-message
          (retry)="loadHello()"
        />
      </div>
    } @else {
      <div class="alone">
        <app-page-state kind="loading" message="Loading the sign-in…" i18n-message />
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
      --page-title-size: var(--fs-display-reading);
      --page-title-line: var(--lh-display-reading);
    }
    h1:focus {
      outline: none;
    }
    p {
      margin: 0;
      color: var(--text2);
    }
    p b {
      color: var(--text);
      font-weight: var(--fw-semibold);
      overflow-wrap: anywhere;
    }
    form {
      display: flex;
      flex-direction: column;
      gap: var(--space-16);
    }
    .alone {
      max-inline-size: var(--auth-width);
      margin: var(--space-72) auto;
      padding-inline: var(--gutter-narrow);
    }
  `,
})
export class PortalSignInPage {
  private readonly client = inject(PortalClient);
  private readonly tasks = inject(PendingTasks);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;
  private readonly field = viewChild<FormField>('field');
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly email = viewChild<ElementRef<HTMLInputElement>>('email');
  protected readonly hello = signal<PortalHello | null>(null);
  protected readonly helloFailed = signal(false);
  protected readonly possessive = possessive;
  protected readonly state = signal<SignInState>(
    this.query.get('state') === 'expired'
      ? 'expired'
      : this.query.get('state') === 'blocked'
        ? 'blocked'
        : 'form',
  );
  /** An expired link's address, so a new one is one click away. */
  protected readonly address = signal(this.query.get('as') ?? '');
  protected readonly sentTo = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly failed = signal(false);
  protected readonly busy = signal(false);
  private readonly next = computed(() => portalNext(this.query.get('next')));

  constructor() {
    void this.loadHello();
  }

  protected loadHello(): Promise<void> {
    this.helloFailed.set(false);
    return trackPending(this.tasks, async () => {
      const answer = await this.client.get('/hello', portalHelloSchema);
      if (answer.ok) this.hello.set(answer.data);
      else this.helloFailed.set(true);
    });
  }

  protected async send(event: Event): Promise<void> {
    event.preventDefault();
    if (this.busy()) return;
    const email = (this.email()?.nativeElement.value ?? '').trim();
    if (!ADDRESS.test(email)) {
      this.error.set($localize`Type an email address.`);
      this.field()?.focus();
      return;
    }
    this.address.set(email);
    this.busy.set(true);
    this.failed.set(false);
    const sent = await trackPending(this.tasks, () => this.requestLink(email));
    this.busy.set(false);
    if (!sent) {
      this.failed.set(true);
      return;
    }
    this.sentTo.set(email);
    this.show('sent');
  }

  /** "Use another address": the empty form. */
  protected again(): void {
    this.address.set('');
    this.error.set(null);
    this.failed.set(false);
    void this.router.navigate([], {
      queryParams: { state: null, as: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    this.show('form');
  }

  /** Whether the server answered: the answer is the same whatever the address, so any answer is "Check your email". */
  private async requestLink(email: string): Promise<boolean> {
    try {
      await fetch('/api/auth/sign-in/magic-link', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, callbackURL: this.next() ?? '/support' }),
        signal: AbortSignal.timeout(10_000),
      });
      return true;
    } catch {
      return false;
    }
  }

  /** A new state's heading takes focus, so it is read out. */
  private show(state: SignInState): void {
    this.state.set(state);
    afterNextRender(() => this.heading()?.nativeElement.focus(), { injector: this.injector });
  }
}
