import { formatDate } from '../ui/format/date';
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
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import {
  MAX_ACTIVE_TOKENS,
  isLoopbackHost,
  type ApiError,
  type CreateToken,
  type Token,
} from '@wilco/contracts';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { NOW } from '../ui/format/now';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { Retry } from '../ui/atoms/retry';
import { Page } from '../ui/layout/page';
import { ConfirmDialog } from '../ui/molecules/confirm-dialog';
import { Disclosure } from '../ui/molecules/disclosure';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { connectionName, defaultTokenName, isClient, type Client } from './clients';
import { ConnectSteps, type Story } from './connect-steps';
import { ConnectTiles, isUse, type Install, type Use } from './connect-tiles';
import { ConnectionList } from './connection-list';
import { SecretPanel } from './secret-panel';
import { TokenForm, type TokenErrors } from './token-form';
import { TokensStore } from './tokens.store';

/** How often the page asks whether the assistant connected, and for how long at most (MCP connect, delivery A2; connect-simple prototype). */
export const WATCH_EVERY_MS = 3_000;
export const WATCH_FOR_MS = 10 * 60_000;
/** After the first call, how many more checks wait for the name the assistant gives itself (its stamp is a write of its own and may land after the last use's). */
const NAME_CHECKS = 3;
const CLIENT_KEY = 'wilco.connect.client';
/** The tile chosen last, per browser (the owner's answer, 2026-12-03). */
export const USE_KEY = 'wilco.connect.use';

/** "Connect your assistant" (connect-simple prototype, approved 2026-12-03): a workspace page. "What do you use?" across the sheet; the chosen tile's steps with "Your connections" in the rail beside them, sign-ins and tokens in one list; the token way last and quieter. After a step's action (Download, Add to Claude, Copy) it looks every few seconds, while the page is in sight and for ten minutes at most, for a sign-in that was not there before, and says "Connected as …". Where sign-in is off (plain http that is not loopback) there are no tiles, only the token way with a line why. The tile is remembered in this browser. The token way keeps its form and secret panel, which waits for the token's first call in the same way. */
@Component({
  selector: 'app-connect-page',
  imports: [
    ButtonDirective,
    Icon,
    Page,
    PageHeader,
    PageState,
    Disclosure,
    ConnectTiles,
    ConnectSteps,
    ConnectionList,
    TokenForm,
    SecretPanel,
  ],
  providers: [TokensStore],
  // The secret never outlives the page: not in the back-forward cache, and the check runs when the person comes back from their terminal.
  host: { '(window:pagehide)': 'forget()', '(window:focus)': 'checkOnReturn()' },
  templateUrl: './connect-page.html',
  styleUrl: './connect-page.css',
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
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });
  /** The chosen tile; null on a first visit. */
  protected readonly use = signal<Use | null>(readUse());
  /** A tile named by the address, whose steps come into view once they are drawn. */
  private readonly named = signal(false);
  /** The assistant whose step the secret panel shows. */
  protected readonly client = signal<Client>(readClient());
  protected readonly defaultName = computed(() =>
    defaultTokenName(this.client(), formatDate(this.now(), 'd MMM', this.locale)),
  );
  protected readonly retry = new Retry();
  protected readonly cap = MAX_ACTIVE_TOKENS;
  protected readonly ready = computed(() => this.store.status() === 'ready');
  /** Where this wilco is; null where sign-in is off. */
  protected readonly install = computed<Install | null>(() => {
    const oauthUrl = this.store.oauthUrl();
    if (!oauthUrl) return null;
    if (this.store.public()) return 'public';
    return isLoopbackHost(new URL(oauthUrl).hostname) ? 'local' : 'vpn';
  });
  /** The token whose revoke is on its way: one at a time. */
  protected readonly revoking = signal<string | null>(null);
  /** What the token way shows: its button, the create form, or the secret panel. */
  private readonly mode = signal<'list' | 'form' | 'secret'>('list');
  /** The panel counts only while its token is still active, so a page whose panel went offers Create token again. */
  protected readonly open = computed(() =>
    this.mode() === 'secret' && !this.shown() ? 'list' : this.mode(),
  );
  protected readonly creating = signal(false);
  protected readonly checking = signal(false);
  protected readonly errors = signal<TokenErrors>({});
  /** The secret of the token just made: held here only, handed to the panel only, and dropped on Done, on a new form, when the page is left or hidden. */
  private readonly secret = signal<{ value: string; tokenId: string } | null>(null);
  protected readonly shown = computed(() => {
    const secret = this.secret();
    const mcpUrl = this.store.mcpUrl();
    const token = this.store.active().find((item) => item.id === secret?.tokenId);
    return secret && mcpUrl && token && this.mode() === 'secret'
      ? { secret: secret.value, mcpUrl, token }
      : null;
  });
  /** The panel's token, while the panel waits on it. */
  private readonly watched = computed(() =>
    this.mode() === 'secret' ? (this.secret()?.tokenId ?? null) : null,
  );

  /** The ids every connection had when the step's action was taken; null before it. A sign-in whose id is not among them is the one that just arrived (ids, not times: the browser's clock is not the server's). */
  private readonly before = signal<ReadonlySet<string> | null>(null);
  /** The sign-in that arrived after the step's action. */
  protected readonly arrived = computed<Token | null>(() => {
    const before = this.before();
    return before
      ? (this.store.active().find((token) => token.kind === 'sign-in' && !before.has(token.id)) ??
          null)
      : null;
  });
  /** The ten minutes of looking ran out: the line stops saying it waits, but `before` stays, so the window's focus can still find the sign-in. */
  private readonly stopped = signal(false);
  protected readonly story = computed<Story>(() =>
    this.arrived() ? 'connected' : this.before() && !this.stopped() ? 'waiting' : 'steps',
  );
  /** The name it connected under: on the internet Desktop and claude.ai are one connector from Claude's servers, so "Claude". */
  protected readonly connectedAs = computed(() => {
    const arrived = this.arrived();
    if (!arrived) return null;
    const use = this.use();
    return this.install() === 'public' && (use === 'desktop' || use === 'claudeai')
      ? 'Claude'
      : connectionName(arrived);
  });

  constructor() {
    void this.store.load();
    // The first connection makes the sidebar's Connect row plain again without a reload (connect and people design): once the list holds a sign-in, or a token that was used, while the session still says none, the session is read again, once per visit.
    const session = inject(SessionStore);
    let asked = false;
    effect(() => {
      if (asked || session.assistantConnected()) return;
      const tokens = [...this.store.active(), ...this.store.ended()];
      if (!tokens.some((token) => token.kind === 'sign-in' || token.lastUsedAt)) return;
      asked = true;
      void session.refresh();
    });
    inject(DestroyRef).onDestroy(() => this.forget());
    // `?use=cli` (the command menu's "Use wilco from the terminal"): that tile, remembered as a click would, and the name taken off the address, so a later choice or a reload is the person's own. A name that is not a tile changes nothing and leaves the address too.
    effect(() => {
      const use = this.params().get('use');
      if (use === null) return;
      if (isUse(use))
        untracked(() => {
          this.choose(use);
          this.named.set(true);
        });
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { use: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    });
    effect(() => {
      if (!this.named() || !this.ready()) return;
      this.named.set(false);
      // Where sign-in is off there are no tiles: the CLI is the token panel's wilco CLI tab. The create form opens for it (unless a panel or the form is open already, or the cap is reached), its Name focused, so the token is named after the CLI and the panel opens on its line; an open panel only switches its tab, keeping its secret.
      if (!this.install()) {
        if (this.use() === 'cli')
          untracked(() => {
            this.client.set('cli');
            if (this.open() === 'list' && !this.store.atCap()) this.startCreate();
          });
        return;
      }
      // The steps' heading takes focus, so the app's arrival rule (focus on the h1, which scrolls back to the top) leaves it.
      afterNextRender(
        () => {
          const heading = this.host.querySelector<HTMLElement>('#wl-connect-steps');
          if (!heading) return;
          heading.tabIndex = -1;
          heading.focus({ preventScroll: true });
          this.host.querySelector('.steps-area')?.scrollIntoView({ block: 'nearest' });
        },
        { injector: this.injector },
      );
    });
    effect(() => storeClient(this.client()));
    // The secret panel waits for its token's first call and name.
    effect((onCleanup) => {
      if (!this.watched()) return;
      let nameChecks = NAME_CHECKS;
      onCleanup(
        this.every(() => {
          const token = this.shown()?.token;
          if (!token || token.lastClient || nameChecks <= 0) return false;
          if (token.lastUsedAt) nameChecks--;
          return true;
        }),
      );
    });
    // The steps wait for a new sign-in; when the time runs out the line goes, so it never says it still looks.
    effect((onCleanup) => {
      if (!this.before() || this.stopped()) return;
      onCleanup(
        this.every(
          () => !this.arrived(),
          () => this.stopped.set(true),
        ),
      );
    });
  }

  /** Refreshes the list every few seconds while `go` says so, for ten minutes at most, then calls `timedOut`; hidden, it waits, and the window's focus checks on the way back. Answers the stop. */
  private every(go: () => boolean, timedOut?: () => void): () => void {
    const until = Date.now() + WATCH_FOR_MS;
    const timer = setInterval(() => {
      if (Date.now() > until) {
        clearInterval(timer);
        timedOut?.();
        return;
      }
      if (!go()) {
        clearInterval(timer);
        return;
      }
      if (this.document.visibilityState === 'hidden') return;
      void this.store.refresh();
    }, WATCH_EVERY_MS);
    return () => clearInterval(timer);
  }

  protected tryAgain(): void {
    void this.retry.again(() => this.store.load());
  }

  /** A tile chosen: remembered, and its steps start over. */
  protected choose(use: Use | null): void {
    this.use.set(use);
    this.before.set(null);
    this.stopped.set(false);
    if (use) storeUse(use);
  }

  /** "Connect Claude Desktop instead": the tile changes and takes focus, as a click on it would. */
  protected switchTo(use: Use): void {
    this.choose(use);
    this.focusLater(() =>
      this.host.querySelector<HTMLElement>(`app-connect-tiles input[value="${use}"]`),
    );
  }

  /** The step's action: from now the page waits for a sign-in that was not there before. A second action keeps the first moment, and looks for ten more minutes. */
  protected acted(): void {
    this.stopped.set(false);
    if (this.before()) return;
    this.before.set(
      new Set([...this.store.active(), ...this.store.ended()].map((token) => token.id)),
    );
  }

  protected startCreate(): void {
    this.forget();
    this.errors.set({});
    this.mode.set('form');
  }

  /** Other's "Use a token": the form opens in the token way, which comes into view. */
  protected useToken(): void {
    this.startCreate();
    afterNextRender(
      () => this.host.querySelector('.token-area')?.scrollIntoView({ block: 'start' }),
      { injector: this.injector },
    );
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

  /** Back from the terminal or Claude: look again, but only while something waits. */
  protected checkOnReturn(): void {
    if (this.shown() || (this.before() && !this.arrived())) void this.checkAgain();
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

  /** Asks first; on yes revokes, says so, and puts focus where the row was: the next row's Revoke, else the previous one's, else the rail's heading. On a failure everything stays and focus stays on the row's Revoke. */
  protected async revoke(token: Token): Promise<void> {
    if (this.revoking()) return;
    const name = connectionName(token);
    const yes = await this.confirm.confirm({
      heading: $localize`Revoke “${name}:name:”?`,
      body: $localize`It stops working at once. This cannot be undone.`,
      action: $localize`Revoke`,
      tone: 'danger',
    });
    if (!yes) return;
    const index = this.store.active().findIndex((item) => item.id === token.id);
    this.revoking.set(token.id);
    const { ok } = await this.store.revoke(token.id);
    this.revoking.set(null);
    if (!ok) {
      this.toasts.show($localize`It was not revoked. Try again.`);
      // Focus goes back to the row's Revoke, also where a click did not focus it (Safari) and the dialog gave it back to the page.
      afterNextRender(() => this.focusAfterRevoke(token), { injector: this.injector });
      return;
    }
    this.toasts.show($localize`Revoked “${name}:name:”`, 'done');
    if (token.id === this.secret()?.tokenId) this.forget();
    const rest = this.store.active();
    const next = rest[index] ?? rest[index - 1] ?? null;
    afterNextRender(() => this.focusAfterRevoke(next), { injector: this.injector });
  }

  /** The row's Revoke; with no row left, the rail's heading. */
  private focusAfterRevoke(next: Token | null): void {
    const target = next
      ? this.host.querySelector<HTMLElement>(`[data-token="${next.id}"] button`)
      : this.host.querySelector<HTMLElement>('#wl-connections');
    target?.focus();
  }
}

function readUse(): Use | null {
  try {
    const stored = localStorage.getItem(USE_KEY);
    return isUse(stored) ? stored : null;
  } catch {
    return null;
  }
}

function storeUse(use: Use): void {
  try {
    localStorage.setItem(USE_KEY, use);
  } catch {
    // Blocked storage: the choice lasts for this visit.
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
