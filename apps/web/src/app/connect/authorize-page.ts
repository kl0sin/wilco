import { Component, InjectionToken, PendingTasks, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import {
  authorizeAnswerSchema,
  authorizePreviewSchema,
  isLoopbackHost,
  type AuthorizeParams,
  type AuthorizePreview,
  type CreateToken,
} from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { trackPending } from '../api/pending';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { Retry } from '../ui/atoms/retry';
import { RelativeTimePipe } from '../ui/format/relative-time';
import { Page } from '../ui/layout/page';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { TokenForm, type TokenErrors } from './token-form';
import { TokensStore } from './tokens.store';

const PARAMS = [
  'response_type',
  'client_id',
  'redirect_uri',
  'code_challenge',
  'code_challenge_method',
  'state',
  'scope',
  'resource',
] as const;

type Ready = Extract<AuthorizePreview, { client: unknown }>;
type State =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'invalid' }
  | { kind: 'error'; host: string; redirect: string }
  | { kind: 'leaving' }
  | { kind: 'ready'; preview: Ready };

/** Sends the browser to the assistant's redirect. Replaced in tests. */
export const LEAVE_APP = new InjectionToken<(url: string) => void>('AUTHORIZE_LEAVE_APP', {
  factory: () => (url) => location.assign(url),
});

/** A loopback redirect goes back by itself; an https one is the person's click, so wilco is never an open redirector (MCP sign-in design, decision 7). */
export function returnsByItself(redirect: string): boolean {
  const url = new URL(redirect);
  return url.protocol === 'http:' && isLoopbackHost(url.hostname);
}

/** The consent page (MCP sign-in design, decision 7): an assistant opened it with its OAuth request in the address. It reads the request from the API, then shows who asks (the name it gave itself, never trusted; for a CIMD client also the host its document came from and its whole client id), where it returns, and the token form with the asked access preselected and Deny and Allow as its buttons. Allow or Deny answers where to go next, and the page goes there with `location.assign`, not a form post (CSP `form-action 'self'`). */
@Component({
  selector: 'app-authorize-page',
  imports: [Page, PageHeader, PageState, TokenForm, RelativeTimePipe],
  providers: [TokensStore],
  template: `
    <app-page width="reading">
      <app-page-header [heading]="heading()" [lead]="lead()" />
      @switch (state().kind) {
        @case ('loading') {
          <app-page-state kind="loading" message="Reading the request…" i18n-message />
        }
        @case ('failed') {
          <app-page-state
            kind="failed"
            message="The request could not be read."
            i18n-message
            [busy]="retry.busy()"
            (retry)="tryAgain()"
          />
        }
        @case ('invalid') {
          <p class="text" i18n>
            In your assistant, clear wilco's sign-in and connect again. In Claude Code: run
            <code>/mcp</code>, choose wilco, then Clear authentication.
          </p>
        }
        @case ('error') {
          @if (errorState(); as error) {
            <p class="text" i18n>Nothing was connected. Go back to your assistant and try again.</p>
            <p class="text">
              <a [href]="error.redirect" i18n>Back to {{ error.host }}</a>
            </p>
          }
        }
        @case ('leaving') {
          <p class="text" role="status" i18n>
            Returning to your assistant. You can close this tab.
          </p>
        }
        @case ('ready') {
          @if (ready(); as preview) {
            <div class="facts">
              <p i18n>It returns to {{ preview.client.redirectHost }}.</p>
              @if (preview.client.document; as document) {
                <p>
                  <ng-container i18n>Its details come from {{ document.host }}.</ng-container>
                  <span class="client-id">{{ document.url }}</span>
                </p>
              }
              <p i18n>wilco cannot confirm this name. Allow only if you started this yourself.</p>
              @if (preview.earlier; as earlier) {
                <p>
                  @if (earlier.lastUsedAt; as used) {
                    <ng-container i18n
                      >Replaces its earlier connection, last used
                      <time [attr.datetime]="used">{{ used | relativeTime }}</time>.</ng-container
                    >
                  } @else {
                    <ng-container i18n>Replaces its earlier connection, never used.</ng-container>
                  }
                </p>
              }
            </div>
            <app-token-form
              [projects]="store.projects()"
              [busy]="busy()"
              [errors]="errors()"
              [defaultName]="preview.client.name"
              [initialScope]="preview.access"
              heading="What it may do"
              i18n-heading
              cancelLabel="Deny"
              i18n-cancelLabel
              submitLabel="Allow"
              i18n-submitLabel
              busyLabel="Allowing…"
              i18n-busyLabel
              (submitted)="allow($event)"
              (cancelled)="deny()"
            />
          }
        }
      }
    </app-page>
  `,
  styles: `
    .facts {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
      margin-block-end: var(--space-28);
      color: var(--text2);
    }
    .facts p,
    .text {
      margin: 0;
    }
    .text + .text {
      margin-block-start: var(--space-12);
    }
    /* The host is as the client sent it: it wraps, never pushes the page sideways. */
    .facts {
      overflow-wrap: anywhere;
    }
    /* A CIMD client's whole client id, quietly under the host it came from. */
    .client-id {
      display: block;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text3);
    }
    code {
      padding: 0 var(--space-4);
      border-radius: var(--radius-sm);
      background: var(--canvas);
      box-shadow: var(--ring-hairline);
      font-family: var(--font-mono);
      font-size: var(--fs-mono-sm);
      font-stretch: var(--stretch-mono);
      color: var(--text);
    }
  `,
})
export class AuthorizePage {
  protected readonly store = inject(TokensStore);
  private readonly api = inject(ApiClient);
  private readonly session = inject(SessionStore);
  private readonly tasks = inject(PendingTasks);
  private readonly toasts = inject(ToastService);
  private readonly leave = inject(LEAVE_APP);
  private readonly params: AuthorizeParams = readParams(inject(ActivatedRoute));
  protected readonly retry = new Retry();
  protected readonly state = signal<State>({ kind: 'loading' });
  protected readonly busy = signal(false);
  protected readonly errors = signal<TokenErrors>({});
  protected readonly ready = computed(() => {
    const state = this.state();
    return state.kind === 'ready' ? state.preview : null;
  });
  protected readonly errorState = computed(() => {
    const state = this.state();
    return state.kind === 'error' ? state : null;
  });
  protected readonly heading = computed(() => {
    const state = this.state();
    if (state.kind === 'ready')
      return $localize`Connect ${state.preview.client.name}:client: to wilco`;
    if (state.kind === 'invalid') return $localize`This sign-in link is not valid`;
    if (state.kind === 'error') return $localize`The sign-in stopped`;
    return $localize`Connect your assistant`;
  });
  protected readonly lead = computed(() => {
    const name = this.session.person()?.name;
    return this.state().kind === 'ready' && name ? $localize`As ${name}:name:` : '';
  });

  constructor() {
    void this.load();
  }

  protected tryAgain(): void {
    void this.retry.again(() => this.load());
  }

  protected allow(token: CreateToken): Promise<void> {
    return this.decide({ decision: 'allow', token });
  }

  protected deny(): Promise<void> {
    return this.decide({ decision: 'deny' });
  }

  private load(): Promise<void> {
    return trackPending(this.tasks, async () => {
      const query = new URLSearchParams(
        Object.entries(this.params).filter((entry): entry is [string, string] => !!entry[1]),
      );
      const [preview] = await Promise.all([
        this.api.get(`/oauth/authorize?${query}`, authorizePreviewSchema),
        this.store.load(),
      ]);
      if (!preview.ok) {
        // 400: a request the API cannot read; 404: sign-in is off on this server.
        this.state.set(
          preview.status === 400 || preview.status === 404
            ? { kind: 'invalid' }
            : { kind: 'failed' },
        );
        return;
      }
      const answer = preview.data;
      if ('client' in answer) this.state.set({ kind: 'ready', preview: answer });
      else if (answer.redirect === null) this.state.set({ kind: 'invalid' });
      else this.goBack(answer.redirect);
    });
  }

  /** Sends Allow or Deny once at a time; the answer says where to go. A refusal of Allow keeps the form as chosen and says why. */
  private async decide(
    choice: { decision: 'deny' } | { decision: 'allow'; token: CreateToken },
  ): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    const result = await this.api.post(
      '/oauth/authorize',
      { params: this.params, ...choice },
      authorizeAnswerSchema,
    );
    this.busy.set(false);
    if (result.ok) {
      this.state.set({ kind: 'leaving' });
      this.leave(result.data.redirect);
      return;
    }
    const { error } = result;
    if (error.code === 'invalid_authorization_request') this.state.set({ kind: 'invalid' });
    else if (error.code === 'validation_failed' && error.fields?.['projectIds'])
      this.errors.set({
        projectIds: $localize`One of these projects is no longer available. Choose again.`,
      });
    else if (error.code === 'validation_failed' && error.fields?.['name'])
      this.errors.set({ name: $localize`Give the token a name of up to 100 characters.` });
    else if (error.code === 'token_limit_reached') this.toasts.show(error.message);
    else this.toasts.show($localize`Nothing was allowed. Try again.`);
  }

  private goBack(redirect: string): void {
    if (returnsByItself(redirect)) {
      this.state.set({ kind: 'leaving' });
      this.leave(redirect);
    } else this.state.set({ kind: 'error', host: new URL(redirect).host, redirect });
  }
}

/** The request's parameters as the assistant put them in the address, the first of each. */
function readParams(route: ActivatedRoute): AuthorizeParams {
  const query = route.snapshot.queryParamMap;
  return Object.fromEntries(
    PARAMS.flatMap((name) => {
      const value = query.get(name);
      return value === null ? [] : [[name, value]];
    }),
  );
}
