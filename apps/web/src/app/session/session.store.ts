import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { Me } from '@wilco/contracts';
import { keepOnlyDraftsOf } from './drafts-sweep';
import { allowRemoteImages } from './remote-images';
import { SessionClient } from './session.client';

export type SessionStatus = 'loading' | 'signedOut' | 'ready' | 'error';

/** The recent issues' and projects' keys, the projects' last views and the lanes their boards drew (commands/recent-issues.ts, shell/recent-projects.ts, issues/board.store.ts), by prefix: their titles, names and habits stay on a browser only until someone signs out. */
const RECENTS = [
  'wilco.recent-issues.',
  'wilco.recent-projects.',
  'wilco.project-views.',
  'wilco.board-lanes:',
];

function forgetRecents(): void {
  try {
    for (const key of Object.keys(localStorage))
      if (RECENTS.some((prefix) => key.startsWith(prefix))) localStorage.removeItem(key);
  } catch {
    // Blocked storage keeps nothing.
  }
}

@Injectable({ providedIn: 'root' })
export class SessionStore {
  private readonly client = inject(SessionClient);
  private readonly router = inject(Router);
  /** undefined until the first answer. */
  private readonly answer = signal<Me | null | 'error' | undefined>(undefined);
  /** The session is a customer's (Customer Service design, "The separation, in the API"): the guards send the tab to the support portal. */
  private readonly customerSession = signal(false);
  readonly customer = this.customerSession.asReadonly();
  /** The session's answer; lazy code reads what the shell does not (`session/ideas-places.ts`). */
  readonly me = computed(() => {
    const answer = this.answer();
    return typeof answer === 'object' ? answer : null;
  });
  private first: Promise<void> | undefined;
  /** The refresh started last; `load()` waits for it when an earlier answer was dropped. */
  private latest: Promise<void> = Promise.resolve();
  /** Counts refreshes and sign-outs, so that only the answer to the latest one is kept. */
  private seq = 0;

  readonly status = computed<SessionStatus>(() => {
    const answer = this.answer();
    if (answer === undefined) return 'loading';
    if (answer === null) return 'signedOut';
    return answer === 'error' ? 'error' : 'ready';
  });
  readonly person = computed(() => this.me()?.user ?? null);
  readonly role = computed(() => this.me()?.organisationRole ?? null);
  readonly rules = computed(() => this.me()?.rules ?? []);
  /** The organisation's Ideas board the person reads, by its key alone (ideas design, "Where Ideas sits"): the shell marks Ideas on its addresses and leaves it out of the project views. */
  readonly ideasBoard = computed(() => this.me()?.ideasBoard ?? null);
  /** One of the person's own assistants has connected (connect and people design): until then the sidebar's Connect row stands out. Unknown is yes, so it never stands out by mistake. */
  readonly assistantConnected = computed(() => this.me()?.assistantConnected !== false);

  /** Asks once, and resolves once the latest refresh has answered. */
  async load(): Promise<void> {
    this.first ??= this.refresh();
    await this.first;
    while (this.status() === 'loading') await this.latest;
  }

  /** Only hides controls: conditions are ignored, as CASL does for a bare subject type. */
  can(action: string, subject: string): boolean {
    return this.rules().some(
      (rule) =>
        !rule.inverted &&
        [rule.action].flat().includes(action) &&
        [rule.subject].flat().includes(subject),
    );
  }

  /** Reads the session again in the background (the window's focus, while no assistant has connected), one request at a time. Its answer is kept only when it is the same person's session, no other read has started, and an assistant has now connected: anything else leaves the session as it was, so a focus neither restarts what reads it nor takes the page to an error or to signing in. */
  recheck(): Promise<void> {
    this.rechecking ??= this.reread().finally(() => (this.rechecking = undefined));
    return this.rechecking;
  }

  private rechecking: Promise<void> | undefined;

  private async reread(): Promise<void> {
    const n = this.seq;
    const answer = await this.client.me();
    // Another person's session (signed in on another tab) is left to the next full read.
    if (
      n === this.seq &&
      typeof answer === 'object' &&
      answer !== null &&
      answer.assistantConnected &&
      answer.user.id === this.person()?.id
    )
      this.answer.set(answer);
  }

  /** Something in the background was refused (the live stream): reads the session, and only when the server says nobody is signed in (401) takes the tab to sign in, coming back to this page afterwards, as any request's 401 does (\`ApiClient\`). Any other answer (a restart's 502, no answer) leaves the session as it is. */
  async endedIfGone(): Promise<void> {
    const n = this.seq;
    const answer = await this.client.me();
    if ((answer !== null && answer !== 'customer') || n !== this.seq || this.answer() === null)
      return;
    this.seq++;
    this.answer.set(null);
    const here = this.router.url;
    if (!here.startsWith('/sign-in'))
      await this.router.navigateByUrl(`/sign-in?returnUrl=${encodeURIComponent(here)}`);
  }

  refresh(): Promise<void> {
    this.latest = this.ask();
    return this.latest;
  }

  private async ask(): Promise<void> {
    const n = ++this.seq;
    const answer = await this.client.me();
    if (n !== this.seq) return;
    // A customer is nobody to the team's app.
    this.customerSession.set(answer === 'customer');
    this.answer.set(answer === 'customer' ? null : answer);
    // Somebody else signed in on this tab: nothing another person typed is theirs to see. An ended session (null) keeps the drafts.
    if (typeof answer === 'object' && answer !== null) {
      keepOnlyDraftsOf(answer.user.id);
      allowRemoteImages(answer.remoteImages === true);
    }
  }

  /** Signs out once the server confirms it; otherwise leaves the person in place and returns false. */
  async signOut(): Promise<boolean> {
    if (!(await this.client.signOut())) return false;
    this.seq++;
    this.answer.set(null);
    keepOnlyDraftsOf(null);
    forgetRecents();
    await this.router.navigateByUrl('/sign-in');
    return true;
  }
}
