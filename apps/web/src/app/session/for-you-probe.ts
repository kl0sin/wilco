import { DOCUMENT, DestroyRef, Injectable, effect, inject, signal, untracked } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { LiveUpdates } from '../live/live-updates';
import { SessionStore } from './session.store';

const MINUTE = 60_000;
/** A live nudge asks at most this often (live updates design, "What is live"); navigations keep the minute. */
const NUDGE_MS = 15_000;
const TIMEOUT_MS = 5000;

/** The sidebar's probe (design "The mark on the sidebar's row"): whether something reached the person since their last look and was not opened. Asked once the session is known, then on a completed navigation and on a return to the tab, each at most once a minute; never by a timer. It loads with the sidebar's deferred mark (`shell/for-you-mark.ts`), out of the initial bundle, and reads `{ new }` by hand with plain fetch and imports nothing of `@wilco/contracts` (plan call 4; a static import puts zod in main). The For you page clears it; an answer asked before the clear is dropped (design call 46). */
@Injectable({ providedIn: 'root' })
export class ForYouProbe {
  private readonly person = inject(SessionStore).person;
  /** The mark is shown. */
  readonly isNew = signal(false);
  /** Bumped by a clear and a new person: an answer from an older generation is dropped. */
  private generation = 0;
  private askedAt = Number.NEGATIVE_INFINITY;
  private nudgedAt = Number.NEGATIVE_INFINITY;
  /** The one ask a nudge inside the 15 s owes, made when they are up. */
  private owed: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    const document = inject(DOCUMENT);
    // A plain subscription, not toSignal: the eager files import nothing of rxjs-interop (App's note). Removed with the injector, so a spec's next TestBed never hears this one.
    const navigated = inject(Router).events.subscribe((event) => {
      if (event instanceof NavigationEnd) this.ask();
    });
    const returned = () => {
      if (document.visibilityState === 'visible') this.ask();
    };
    document.addEventListener('visibilitychange', returned);
    // Something changed in a project the person reads: perhaps something for them. A catch-up is a return to the tab, which asks above.
    const live = inject(LiveUpdates).watch({ project: null }, (read) =>
      read.catchUp ? undefined : this.nudged(),
    );
    inject(DestroyRef).onDestroy(() => {
      live();
      if (this.owed) clearTimeout(this.owed);
      navigated.unsubscribe();
      document.removeEventListener('visibilitychange', returned);
    });
    // Signed in (or another person): a new mark, asked at once.
    let who: string | null = null;
    effect(() => {
      const id = this.person()?.id ?? null;
      if (id === who) return;
      who = id;
      untracked(() => {
        this.generation++;
        this.isNew.set(false);
        if (id !== null) this.ask(true);
      });
    });
  }

  /** Asks the server, unless it was asked less than a minute ago (`force`: the session just became known). */
  async ask(force = false): Promise<void> {
    if (this.person() === null) return;
    const now = Date.now();
    if (!force && now - this.askedAt < MINUTE) return;
    this.askedAt = now;
    const generation = this.generation;
    try {
      const response = await fetch('/api/v1/me/for-you/new', {
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) return;
      const body: unknown = await response.json();
      const answer = typeof body === 'object' && body !== null && 'new' in body ? body.new : null;
      if (typeof answer === 'boolean' && generation === this.generation) this.isNew.set(answer);
    } catch {
      // No answer: the mark stays as it was.
    }
  }

  /** A live nudge: asks at once, at most once every 15 s; one inside them is owed, so a mention right after another change still lights the mark. */
  nudged(): Promise<void> {
    const left = this.nudgedAt + NUDGE_MS - Date.now();
    if (left > 0) {
      this.owed ??= setTimeout(() => {
        this.owed = null;
        void this.nudged();
      }, left);
      return Promise.resolve();
    }
    this.nudgedAt = Date.now();
    return this.ask(true);
  }

  /** The For you page drew its read and stamped the look: the mark goes, and an answer still on its way is dropped. */
  cleared(): void {
    this.generation++;
    this.isNew.set(false);
  }
}
