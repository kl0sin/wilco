import { Injectable, InjectionToken, PendingTasks, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import type { AuthMethods } from '@wilco/contracts';
import { SessionClient, type DevSignInResult } from '../session/session.client';
import { SessionStore } from '../session/session.store';

/** Leaves the app for another address (Google's sign-in, the support portal), as a fresh page. Replaced in tests. */
export const LEAVE_APP = new InjectionToken<(url: string) => void>('LEAVE_APP', {
  factory: () => (url) => {
    window.location.href = url;
  },
});

type Problem =
  Exclude<DevSignInResult, 'ok'> | 'server_error' | 'not_sent' | 'not_linked' | 'other_way';
const NO_WAYS: AuthMethods = { google: false, email: false, dev: false };
export type SignInAttempt = 'email' | 'google' | 'retry' | 'dev';
/** What the card shows: the ways in, "Check your email" once a link was asked for, or what a link came to (`?state=`, from the page a link opens). */
export type SignInView = 'form' | 'sent' | 'expired' | 'blocked';

const SENTENCES: Record<Problem, string> = {
  not_invited: $localize`This Google account has no access to this wilco. Ask an Owner or Admin to invite it.`,
  user_disabled: $localize`This account has been disabled.`,
  failed: $localize`Sign-in failed. Try again.`,
  not_sent: $localize`The link could not be sent. Try again.`,
  not_linked: $localize`This address signs in with a link by email.`,
  other_way: $localize`This address is tied to another way to sign in. Ask whoever runs your wilco.`,
  server_error: $localize`Something went wrong on our side. Try again in a moment.`,
};

function problemOf(error: string | null): Problem | null {
  if (error === null) return null;
  // `domain_not_allowed` is what a server before invitations sends for the same refusal.
  if (error === 'not_invited' || error === 'domain_not_allowed') return 'not_invited';
  // Somebody who joined with a link by email (or with another Google account), at Google's button: the accounts are never joined.
  if (error === 'account_not_linked') return 'not_linked';
  return error === 'user_disabled' || error === 'server_error' ? error : 'failed';
}

const viewOf = (state: string | null): SignInView =>
  state === 'expired' || state === 'blocked' ? state : 'form';

/** A path of this app to go back to after signing in: one `/`, no other site, not the sign-in page itself; anything else is `/`. */
export function returnPath(value: string | null): string {
  // Browsers drop tabs and line breaks from an address, so `/\t/x` would become `//x`: no space or control character at all.
  return value && /^\/(?![/\\])[^\s\p{Cc}]*$/u.test(value) && !value.startsWith('/sign-in')
    ? value
    : '/';
}

/** What the sign-in page does, without its look: the ways in this server offers (loading, offered, none, or not read), one attempt at a time, the sentence that says why the last one failed, and the way back to the page a person was on. Provided by the page. Each attempt resolves when it is over, so the page can move focus to the sentence. */
@Injectable()
export class SignInFlow {
  private readonly client = inject(SessionClient);
  private readonly store = inject(SessionStore);
  private readonly router = inject(Router);
  private readonly leave = inject(LEAVE_APP);
  private readonly tasks = inject(PendingTasks);
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;
  /** `returnUrl` after an ended session, `next` from the guard (a page asked for while signed out). */
  private readonly returnUrl = returnPath(this.query.get('returnUrl') ?? this.query.get('next'));

  /** The ways in: undefined until the server answers, null when they could not be read. */
  private readonly ways = signal<AuthMethods | null | undefined>(undefined);
  /** The ways in this server offers; none while they are unknown. */
  readonly methods = computed(() => this.ways() ?? NO_WAYS);
  /** The ways in are on their way. */
  readonly loading = computed(() => this.ways() === undefined);
  /** The server answered, and offers no way in at all. */
  readonly noWays = computed(() => {
    const ways = this.ways();
    return !!ways && !ways.google && !ways.email && !ways.dev;
  });
  private readonly problem = signal<Problem | null>(problemOf(this.query.get('error')));
  /** Why the last attempt failed, or null. */
  readonly sentence = computed(() => {
    const problem = this.problem();
    if (problem !== 'not_linked') return problem ? SENTENCES[problem] : null;
    // A link helps only where links are on; said once the server has answered whether they are.
    if (this.loading()) return null;
    return SENTENCES[this.methods().email ? 'not_linked' : 'other_way'];
  });
  private readonly shown = signal<SignInView>(viewOf(this.query.get('state')));
  readonly view = computed<SignInView>(() =>
    // No new link where the server sends none: the ways in instead.
    this.shown() === 'expired' && !this.loading() && !this.methods().email ? 'form' : this.shown(),
  );
  /** The address a link was asked for, or an expired link's, so a new one is one click away. */
  private readonly asked = signal(this.query.get('as') ?? '');
  readonly address = this.asked.asReadonly();
  /** The session or the ways in could not be read: reading them again is the way on. */
  readonly offerRetry = computed(() => this.problem() === 'server_error');
  /** A request met an ended session: the page says so, and signing in goes back there. */
  readonly sessionEnded = this.query.has('returnUrl');
  private readonly running = signal<SignInAttempt | null>(null);
  /** The attempt on its way: its button says so, the others wait for it. */
  readonly pending = this.running.asReadonly();

  constructor() {
    void this.tasks.run(() => this.readWays());
  }

  /** Whether another attempt than this one is on its way. */
  waits(kind: SignInAttempt): boolean {
    const pending = this.running();
    return pending !== null && pending !== kind;
  }

  /** Asks for a link. The server answers the same whatever the address, so any answer is "Check your email". */
  emailLink(address: string): Promise<void> {
    return this.attempt('email', async () => {
      this.asked.set(address);
      if (await this.client.emailLink(address, this.returnUrl)) this.shown.set('sent');
      else this.problem.set('not_sent');
    });
  }

  /** Back to the ways in, with nothing typed. */
  another(): void {
    this.asked.set('');
    this.shown.set('form');
    // The address and the state leave the page's address too, so a reload shows what the page shows.
    void this.router.navigate([], {
      queryParams: { state: null, as: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  google(): Promise<void> {
    return this.attempt('google', async () => {
      const url = await this.client.googleUrl(this.returnUrl);
      if (url) this.leave(url);
      else this.problem.set('failed');
    });
  }

  /** Reads again what could not be read: the ways in when they are missing, then the session; opens the app once somebody is signed in. */
  retry(): Promise<void> {
    return this.attempt('retry', async () => {
      if (this.ways() === null && !(await this.readWays())) return;
      await this.openApp();
    });
  }

  devSignIn(email: string, name: string): Promise<void> {
    return this.attempt('dev', async () => {
      const result = await this.client.devSignIn(email, name);
      if (result === 'ok') await this.openApp(true);
      else this.problem.set(result);
    });
  }

  /** Runs one attempt at a time: clears the last sentence and keeps the page busy until the attempt ends. Another attempt meanwhile does nothing. The client never throws, but opening the app can (its page fails to load after a new release): that is a failure on our side, said like one. */
  private attempt(kind: SignInAttempt, work: () => Promise<void>): Promise<void> {
    if (this.running()) return Promise.resolve();
    this.problem.set(null);
    this.running.set(kind);
    const done = (async () => {
      try {
        await work();
      } catch {
        this.problem.set('server_error');
      } finally {
        this.running.set(null);
      }
    })();
    this.tasks.run(() => done);
    return done;
  }

  /** Reads the ways in; when they cannot be read, says so and offers to try again. Whether they could be read. */
  private async readWays(): Promise<boolean> {
    const ways = await this.client.methods();
    this.ways.set(ways);
    if (ways === null) this.problem.set('server_error');
    return ways !== null;
  }

  /** Reads the session and opens the app when somebody is signed in; after a sign-in, nobody signed in is a failure. */
  private async openApp(afterSignIn = false): Promise<void> {
    await this.store.refresh();
    // A customer signed in through the team's development sign-in: the portal is theirs, opened as a fresh page, as the portal's own crossings do.
    if (this.store.customer()) return this.leave('/support');
    const status = this.store.status();
    if (status === 'ready') await this.router.navigateByUrl(this.returnUrl);
    else if (status === 'error') this.problem.set('server_error');
    else if (afterSignIn) this.problem.set('failed');
  }
}
