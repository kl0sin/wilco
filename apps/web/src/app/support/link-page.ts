import { Component, PendingTasks, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { portalHelloSchema, portalSignedInSchema, type PortalHello } from '@wilco/contracts';
import { trackPending } from '../api/pending';
import { ButtonDirective } from '../ui/atoms/button';
import { PageState } from '../ui/molecules/page-state';
import { AuthFrame } from './auth-frame';
import { PORTAL_LOAD, PortalClient } from './portal.client';
import { possessive } from './portal-marks';
import { portalNext } from './sign-in-page';

/** The page a sign-in link opens (Customer Service design, "Sign-in for customers"): "Sign in to <Org>’s support", the address, and one button. The session starts only on its click, so a mail scanner that opens links cannot use one up. A used or expired link, or an address that may not sign in, goes back to the sign-in page with its state; signed in, the page the link names (`next`, a portal page) or the portal's start. */
@Component({
  selector: 'app-portal-link-page',
  imports: [AuthFrame, ButtonDirective, PageState],
  template: `
    @if (hello(); as hello) {
      <app-auth-frame [organisation]="hello.organisation" [teamMail]="!!hello.teamMail">
        <h1 class="wl-page-title" i18n>Sign in to {{ possessive(hello.organisation) }} support</h1>
        @if (address) {
          <p i18n>
            As <b>{{ address }}</b>.
          </p>
        }
        @if (failed()) {
          <p class="wl-error" role="alert" i18n>
            Could not sign in. Check your connection and try again.
          </p>
        }
        <button
          type="button"
          appButton="ink"
          size="xl"
          block
          [busy]="busy()"
          busyLabel="Signing in…"
          i18n-busyLabel
          (click)="signIn()"
          i18n
        >
          Sign in
        </button>
        <p class="small" i18n>Not you, or did not ask for it? Close this page; nothing happens.</p>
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
    p {
      margin: 0;
      color: var(--text2);
    }
    p b {
      color: var(--text);
      font-weight: var(--fw-semibold);
      overflow-wrap: anywhere;
    }
    .small {
      font-size: var(--fs-small);
      color: var(--text3);
    }
    .alone {
      max-inline-size: var(--auth-width);
      margin: var(--space-72) auto;
      padding-inline: var(--gutter-narrow);
    }
  `,
})
export class PortalLinkPage {
  private readonly client = inject(PortalClient);
  private readonly tasks = inject(PendingTasks);
  private readonly router = inject(Router);
  private readonly fullLoad = inject(PORTAL_LOAD);
  protected readonly possessive = possessive;
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;
  private readonly token = this.query.get('token') ?? '';
  private readonly next = portalNext(this.query.get('next'));
  protected readonly address = this.query.get('as');
  protected readonly hello = signal<PortalHello | null>(null);
  protected readonly helloFailed = signal(false);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);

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

  protected async signIn(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.failed.set(false);
    const answer = await trackPending(this.tasks, () =>
      this.client.post(
        '/sign-in',
        {
          token: this.token || '-',
          ...(this.address ? { as: this.address } : {}),
          ...(this.next ? { next: this.next } : {}),
        },
        portalSignedInSchema,
      ),
    );
    if (answer.ok) {
      // A full load of a portal page only: a team page the tab showed before reads the session afresh, and no answer leads off the portal.
      this.fullLoad(portalNext(answer.data.next) ?? '/support');
      return;
    }
    this.busy.set(false);
    const code = answer.error.code;
    if (code === 'link_expired' || code === 'cannot_sign_in' || answer.status === 422) {
      await this.router.navigate(['/support/sign-in'], {
        queryParams: {
          state: code === 'cannot_sign_in' ? 'blocked' : 'expired',
          ...(this.address && code !== 'cannot_sign_in' ? { as: this.address } : {}),
          ...(this.next ? { next: this.next } : {}),
        },
        replaceUrl: true,
      });
      return;
    }
    this.failed.set(true);
  }
}
