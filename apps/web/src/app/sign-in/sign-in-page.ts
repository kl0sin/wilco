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

@Component({
  selector: 'app-sign-in-page',
  templateUrl: './sign-in-page.html',
  styles: `
    .page {
      align-items: center;
      padding-top: 32px;
    }
    .card {
      display: flex;
      flex-direction: column;
      gap: 20px;
      box-sizing: border-box;
      width: 100%;
      max-width: 400px;
      padding: 32px;
      border-radius: 12px;
      background: var(--card);
      box-shadow: var(--card-shadow);
    }
    h2 {
      margin: 0;
      font-size: 13px;
      font-weight: 600;
      color: var(--text2);
    }
    form,
    .field {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    label {
      font-size: 13px;
      color: var(--text2);
    }
    .pill {
      box-sizing: border-box;
      height: 36px;
      border: 0;
      border-radius: 999px;
      font: inherit;
    }
    input {
      padding: 0 14px;
      background: var(--field);
      box-shadow: inset 0 0 0 1px var(--control-ring);
      color: var(--text);
    }
    button {
      padding: 0 16px;
      font-weight: 600;
      cursor: pointer;
    }
    button:disabled {
      opacity: 0.6;
      cursor: progress;
    }
    .accent {
      background: var(--accent);
      color: var(--on-accent);
    }
    .ink {
      background: var(--ink);
      color: var(--on-ink);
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
  protected readonly problem = signal<Problem | null>(
    problemOf(inject(ActivatedRoute).snapshot.queryParamMap.get('error')),
  );
  protected readonly sentence = computed(() => {
    const problem = this.problem();
    return problem ? SENTENCES[problem] : null;
  });

  /** A sign-in, Google start or retry is on its way: the buttons wait for it. */
  protected readonly busy = signal(false);

  constructor() {
    void this.tasks.run(async () => this.methods.set(await this.client.methods()));
  }

  protected google(): void {
    this.attempt(async () => {
      const url = await this.client.googleUrl();
      if (url) this.leave(url);
      else this.fail('failed');
    });
  }

  /** Reads the session again after it could not be read; opens the app once it can. */
  protected retry(): void {
    this.attempt(() => this.openApp());
  }

  protected devSignIn(event: Event): void {
    event.preventDefault();
    const data = new FormData(event.target as HTMLFormElement);
    const email = String(data.get('email') ?? '');
    const name = String(data.get('name') ?? '');
    this.attempt(async () => {
      const result = await this.client.devSignIn(email, name);
      if (result === 'ok') await this.openApp(true);
      else this.fail(result);
    });
  }

  /** Runs one attempt at a time: clears the last sentence and keeps the page busy until the attempt ends. */
  private attempt(work: () => Promise<void>): void {
    if (this.busy()) return;
    this.problem.set(null);
    this.busy.set(true);
    void this.tasks.run(async () => {
      try {
        await work();
      } finally {
        this.busy.set(false);
      }
    });
  }

  /** Reads the session and opens the app when somebody is signed in; after a sign-in, nobody signed in is a failure. */
  private async openApp(afterSignIn = false): Promise<void> {
    await this.store.refresh();
    const status = this.store.status();
    if (status === 'ready') await this.router.navigateByUrl('/');
    else if (status === 'error') this.fail('server_error');
    else if (afterSignIn) this.fail('failed');
  }

  /** Shows the sentence and moves focus to it, so keyboard and screen reader users land on it. */
  private fail(problem: Problem): void {
    this.problem.set(problem);
    afterNextRender(() => this.alert()?.nativeElement.focus(), { injector: this.injector });
  }
}
