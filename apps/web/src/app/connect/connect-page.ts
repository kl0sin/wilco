import { formatDate } from '@angular/common';
import {
  Component,
  DOCUMENT,
  ElementRef,
  Injector,
  DestroyRef,
  LOCALE_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { MAX_ACTIVE_TOKENS, type ApiError, type CreateToken, type Token } from '@wilco/contracts';
import { ToastService } from '../toasts/toast.service';
import { NOW } from '../ui/format/now';
import { Icon } from '../ui/atoms/icon';
import { ButtonDirective } from '../ui/atoms/button';
import { Retry } from '../ui/atoms/retry';
import { Page } from '../ui/layout/page';
import { ConfirmDialog } from '../ui/molecules/confirm-dialog';
import { Disclosure } from '../ui/molecules/disclosure';
import { EmptyState } from '../ui/molecules/empty-state';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { AssistantArt } from './assistant-art';
import { defaultTokenName, isClient, type Client } from './clients';
import { SecretPanel } from './secret-panel';
import { SignInLine } from './sign-in-line';
import { TokenForm, type TokenErrors } from './token-form';
import { TokenList } from './token-list';
import { TokensStore } from './tokens.store';

/** How often the open panel asks whether the assistant called, and for how long at most (MCP connect, delivery A2). */
export const WATCH_EVERY_MS = 3_000;
export const WATCH_FOR_MS = 10 * 60_000;
/** After the first call, how many more checks wait for the name the assistant gives itself (its stamp is a write of its own and may land after the last use's). */
const NAME_CHECKS = 3;
const CLIENT_KEY = 'wilco.connect.client';

/** "Connect your assistant" (connect mockups): a container that loads the person's tokens, picks the state, and revokes after the confirm dialog; the rows are `TokenList`'s. While the secret panel is open and the page is in sight, it checks every few seconds whether the assistant called, for ten minutes at most. The assistant chosen in the panel is remembered in this browser, and a token whose name is left empty is named after it. */
@Component({
  selector: 'app-connect-page',
  imports: [
    ButtonDirective,
    Icon,
    Page,
    PageHeader,
    PageState,
    EmptyState,
    Disclosure,
    AssistantArt,
    TokenList,
    TokenForm,
    SecretPanel,
    SignInLine,
  ],
  providers: [TokensStore],
  // The secret never outlives the page: not in the back-forward cache, and Check again runs when the person comes back from their terminal.
  host: { '(window:pagehide)': 'forget()', '(window:focus)': 'checkOnReturn()' },
  templateUrl: './connect-page.html',
  styles: `
    /* The cap sentence stands where Create token would: small, quiet, at the header's end. */
    .cap {
      max-inline-size: var(--aside-width);
      margin: 0;
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      color: var(--text2);
      text-align: end;
    }
    /* The token way under the sign-in line: its heading and one quiet sentence. */
    .or {
      margin-block-end: var(--space-24);
    }
    .or p {
      margin: var(--space-4) 0 0;
      color: var(--text2);
    }
    .ended {
      --disclosure-indent: 0;
      display: block;
      margin-block-start: var(--space-28);
    }
    /* The form and the secret panel open at the top, over the list. */
    .opened {
      display: block;
      margin-block-end: var(--space-36);
    }
    @media (width < 640px) {
      .cap {
        text-align: start;
      }
    }
  `,
})
export class ConnectPage {
  protected readonly store = inject(TokensStore);
  private readonly confirm = inject(ConfirmDialog);
  private readonly toasts = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly document = inject(DOCUMENT);
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  /** The assistant whose step the panel shows. */
  protected readonly client = signal<Client>(readClient());
  protected readonly defaultName = computed(() =>
    defaultTokenName(this.client(), formatDate(this.now(), 'd MMM', this.locale)),
  );
  protected readonly retry = new Retry();
  protected readonly cap = MAX_ACTIVE_TOKENS;
  protected readonly ready = computed(() => this.store.status() === 'ready');
  /** The token whose revoke is on its way: one at a time. */
  protected readonly revoking = signal<string | null>(null);
  /** What opens at the top of the page: nothing, the create form, or the secret panel. */
  private readonly mode = signal<'list' | 'form' | 'secret'>('list');
  /** What the page shows: the panel counts only while its token is still active, so a page whose panel went (its token revoked or gone from the list) offers Create token again. */
  protected readonly open = computed(() =>
    this.mode() === 'secret' && !this.shown() ? 'list' : this.mode(),
  );
  protected readonly creating = signal(false);
  protected readonly checking = signal(false);
  protected readonly errors = signal<TokenErrors>({});
  /** The secret of the token just made: held here only, handed to the panel only, and dropped on Done, on a new form, when the page is left or hidden. */
  private readonly secret = signal<{ value: string; tokenId: string } | null>(null);
  /** What the panel shows: the secret with the token as the list has it now (Check again brings its last use). */
  protected readonly shown = computed(() => {
    const secret = this.secret();
    const mcpUrl = this.store.mcpUrl();
    const token = this.store.active().find((item) => item.id === secret?.tokenId);
    return secret && mcpUrl && token && this.mode() === 'secret'
      ? { secret: secret.value, mcpUrl, token }
      : null;
  });

  /** The token the open panel waits on, or null. */
  private readonly watched = computed(() =>
    this.mode() === 'secret' ? (this.secret()?.tokenId ?? null) : null,
  );

  constructor() {
    void this.store.load();
    inject(DestroyRef).onDestroy(() => this.forget());
    effect(() => storeClient(this.client()));
    effect((onCleanup) => {
      if (!this.watched()) return;
      const until = Date.now() + WATCH_FOR_MS;
      let nameChecks = NAME_CHECKS;
      const timer = setInterval(() => {
        const token = this.shown()?.token;
        if (Date.now() > until || !token || token.lastClient || nameChecks <= 0) {
          clearInterval(timer);
          return;
        }
        // Hidden, it waits: the window's focus checks on the way back.
        if (this.document.visibilityState === 'hidden') return;
        if (token.lastUsedAt) nameChecks--;
        void this.store.refresh();
      }, WATCH_EVERY_MS);
      onCleanup(() => clearInterval(timer));
    });
  }

  protected tryAgain(): void {
    void this.retry.again(() => this.store.load());
  }

  protected startCreate(): void {
    this.forget();
    this.errors.set({});
    this.mode.set('form');
  }

  protected cancel(): void {
    if (this.creating()) return;
    this.mode.set('list');
    this.focusLater(() => this.host.querySelector<HTMLElement>('.create-token'));
  }

  /** Sends the form once at a time. On success the panel takes the form's place; on a refusal the form stays as typed and says why, or a toast does. */
  protected async create(input: CreateToken): Promise<void> {
    if (this.creating()) return;
    this.creating.set(true);
    const result = await this.store.create(input);
    this.creating.set(false);
    if (result.ok) {
      this.errors.set({});
      this.secret.set({ value: result.created.secret, tokenId: result.created.token.id });
      this.mode.set('secret');
      return;
    }
    this.refused(result.error);
  }

  protected async checkAgain(): Promise<void> {
    if (this.checking()) return;
    this.checking.set(true);
    await this.store.refresh();
    this.checking.set(false);
  }

  /** Back from the terminal: look again, but only while the panel waits for the assistant. */
  protected checkOnReturn(): void {
    if (this.shown()) void this.checkAgain();
  }

  /** Done: the secret goes, and focus goes to the new token's row. */
  protected done(): void {
    const id = this.secret()?.tokenId ?? null;
    this.forget();
    this.focusLater(() =>
      id
        ? this.host.querySelector<HTMLElement>(`[data-token="${id}"] button`)
        : this.host.querySelector<HTMLElement>('.create-token'),
    );
  }

  /** Drops the secret and closes the panel. */
  protected forget(): void {
    this.secret.set(null);
    if (this.mode() === 'secret') this.mode.set('list');
  }

  private refused(error: ApiError): void {
    if (error.statusCode === 0) {
      // No answer: the server may have made it, and the secret is lost with the answer. The list shows it before the person tries again.
      this.toasts.show(
        $localize`The token may not have been created. Check the list before trying again.`,
      );
      void this.store.refresh();
    } else if (error.code === 'token_limit_reached') {
      this.toasts.show(
        $localize`You have ${MAX_ACTIVE_TOKENS}:count: active tokens. Revoke one to create another.`,
      );
      void this.store.refresh();
    } else if (error.code === 'validation_failed' && error.fields?.['projectIds']) {
      this.errors.set({
        projectIds: $localize`One of these projects is no longer available. Choose again.`,
      });
    } else if (error.code === 'validation_failed' && error.fields?.['name']) {
      this.errors.set({ name: $localize`Give the token a name of up to 100 characters.` });
    } else {
      this.toasts.show($localize`The token was not created. Try again.`);
    }
  }

  private focusLater(target: () => HTMLElement | null): void {
    afterNextRender(() => target()?.focus(), { injector: this.injector });
  }

  /** Asks first; on yes revokes, says so, and puts focus where the row was: the next row's Revoke, else the previous one's, else the heading that took the list's place. On a failure everything stays and focus stays on the row's Revoke. */
  protected async revoke(token: Token): Promise<void> {
    if (this.revoking()) return;
    const yes = await this.confirm.confirm({
      heading: $localize`Revoke “${token.name}:name:”?`,
      body: $localize`Assistants using it stop working at once. This cannot be undone.`,
      action: $localize`Revoke token`,
      tone: 'danger',
    });
    if (!yes) return;
    const index = this.store.active().findIndex((item) => item.id === token.id);
    this.revoking.set(token.id);
    const { ok } = await this.store.revoke(token.id);
    this.revoking.set(null);
    if (!ok) {
      this.toasts.show($localize`The token was not revoked. Try again.`);
      // Focus goes back to the row's Revoke, also where a click did not focus it (Safari) and the dialog gave it back to the page.
      afterNextRender(() => this.focusAfterRevoke(token), { injector: this.injector });
      return;
    }
    this.toasts.show($localize`Token revoked`, 'done');
    if (token.id === this.secret()?.tokenId) this.forget();
    const rest = this.store.active();
    const next = rest[index] ?? rest[index - 1] ?? null;
    afterNextRender(() => this.focusAfterRevoke(next), { injector: this.injector });
  }

  /** The row's Revoke; with no row left, the empty state's heading, or the heading of the form open above the list. */
  private focusAfterRevoke(next: Token | null): void {
    const target = next
      ? this.host.querySelector<HTMLElement>(`[data-token="${next.id}"] button`)
      : this.host.querySelector<HTMLElement>('app-empty-state h2, .opened h2');
    if (!target) return;
    if (!next) target.tabIndex = -1;
    target.focus();
  }
}

function readClient(): Client {
  try {
    const stored = localStorage.getItem(CLIENT_KEY);
    return isClient(stored) ? stored : 'claude';
  } catch {
    return 'claude';
  }
}

function storeClient(client: Client): void {
  try {
    localStorage.setItem(CLIENT_KEY, client);
  } catch {
    // Blocked storage: the choice lasts for this visit.
  }
}
