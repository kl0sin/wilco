import {
  Component,
  ElementRef,
  InjectionToken,
  Injector,
  PendingTasks,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import type { AuthMethods } from '@wilco/contracts';
import { SessionClient, type DevSignInResult } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ButtonDirective } from '../ui/atoms/button';
import { InputDirective } from '../ui/atoms/input';
import { FormField } from '../ui/molecules/form-field';
import { PageHeader } from '../ui/molecules/page-header';
import { Stage } from '../ui/layout/stage';

/** Leaves the app for another address (Google's sign-in). Replaced in tests. */
export const LEAVE_APP = new InjectionToken<(url: string) => void>('LEAVE_APP', {
  factory: () => (url) => {
    window.location.href = url;
  },
});

type Problem = Exclude<DevSignInResult, 'ok'> | 'server_error';

const SENTENCES: Record<Problem, string> = {
  domain_not_allowed: $localize`This account is not from an allowed domain.`,
  user_disabled: $localize`This account has been disabled.`,
  failed: $localize`Sign-in failed. Try again.`,
  server_error: $localize`Something went wrong on our side. Try again in a moment.`,
};

function problemOf(error: string | null): Problem | null {
  if (error === null) return null;
  return error === 'domain_not_allowed' || error === 'user_disabled' || error === 'server_error'
    ? error
    : 'failed';
}

/** A path of this app to go back to after signing in: one `/`, no other site, not the sign-in page itself; anything else is `/`. */
export function returnPath(value: string | null): string {
  // Browsers drop tabs and line breaks from an address, so `/\t/x` would become `//x`: no space or control character at all.
  return value && /^\/(?![/\\])[^\s\p{Cc}]*$/u.test(value) && !value.startsWith('/sign-in')
    ? value
    : '/';
}

@Component({
  selector: 'app-sign-in-page',
  imports: [ButtonDirective, InputDirective, FormField, Stage, PageHeader],
  templateUrl: './sign-in-page.html',
  styles: `
    app-page-header {
      --page-header-space: 0;
    }
    .card {
      display: flex;
      flex-direction: column;
      gap: 20px;
      box-sizing: border-box;
      width: 100%;
      max-width: 400px;
      padding: 32px;
    }
    h2 {
      margin: 0;
      font-size: 13px;
      font-weight: 600;
      color: var(--text2);
    }
    form {
      display: flex;
      flex-direction: column;
      gap: var(--space-14);
    }
    [role='alert'] {
      margin: 0;
      color: var(--text);
    }
  `,
})
export class SignInPage {
  private readonly client = inject(SessionClient);
  private readonly store = inject(SessionStore);
  private readonly router = inject(Router);
  private readonly leave = inject(LEAVE_APP);
  private readonly tasks = inject(PendingTasks);
  private readonly injector = inject(Injector);
  private readonly alert = viewChild<ElementRef<HTMLElement>>('alert');

  protected readonly methods = signal<AuthMethods>({ google: false, dev: false });
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;
  protected readonly problem = signal<Problem | null>(problemOf(this.query.get('error')));
  /** A request met an ended session: the page says so, and signing in goes back there. */
  protected readonly sessionEnded = this.query.has('returnUrl');
  protected readonly ended = $localize`Your session ended. Sign in to continue.`;
  private readonly returnUrl = returnPath(this.query.get('returnUrl'));
  protected readonly sentence = computed(() => {
    const problem = this.problem();
    return problem ? SENTENCES[problem] : null;
  });

  /** The sign-in, Google start or retry on its way: its button says so, the others wait for it. */
  protected readonly pending = signal<'google' | 'retry' | 'dev' | null>(null);

  /** Whether another attempt than this one is on its way. */
  protected waits(kind: 'google' | 'dev'): boolean {
    const pending = this.pending();
    return pending !== null && pending !== kind;
  }

  constructor() {
    void this.tasks.run(async () => this.methods.set(await this.client.methods()));
  }

  protected google(): void {
    this.attempt('google', async () => {
      const url = await this.client.googleUrl(this.returnUrl);
      if (url) this.leave(url);
      else this.fail('failed');
    });
  }

  /** Reads the session again after it could not be read; opens the app once it can. */
  protected retry(): void {
    this.attempt('retry', () => this.openApp());
  }

  protected devSignIn(event: Event): void {
    event.preventDefault();
    const data = new FormData(event.target as HTMLFormElement);
    const email = String(data.get('email') ?? '');
    const name = String(data.get('name') ?? '');
    this.attempt('dev', async () => {
      const result = await this.client.devSignIn(email, name);
      if (result === 'ok') await this.openApp(true);
      else this.fail(result);
    });
  }

  /** Runs one attempt at a time: clears the last sentence and keeps the page busy until the attempt ends. */
  private attempt(kind: 'google' | 'retry' | 'dev', work: () => Promise<void>): void {
    if (this.pending()) return;
    this.problem.set(null);
    this.pending.set(kind);
    void this.tasks.run(async () => {
      try {
        await work();
      } finally {
        this.pending.set(null);
      }
    });
  }

  /** Reads the session and opens the app when somebody is signed in; after a sign-in, nobody signed in is a failure. */
  private async openApp(afterSignIn = false): Promise<void> {
    await this.store.refresh();
    const status = this.store.status();
    if (status === 'ready') await this.router.navigateByUrl(this.returnUrl);
    else if (status === 'error') this.fail('server_error');
    else if (afterSignIn) this.fail('failed');
  }

  /** Shows the sentence and moves focus to it, so keyboard and screen reader users land on it. */
  private fail(problem: Problem): void {
    this.problem.set(problem);
    afterNextRender(() => this.alert()?.nativeElement.focus(), { injector: this.injector });
  }
}
