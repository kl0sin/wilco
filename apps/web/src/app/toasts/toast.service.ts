import { Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { SessionStore } from '../session/session.store';

/** A failure interrupts (role="alert"); a confirmation such as "FLT-449 moved" waits its turn (role="status"). */
export type ToastTone = 'failure' | 'done';

/** One message at a time; a new one replaces the last. A message belongs to the page and the person it was shown for: every completed navigation clears it, it shows only while that person is signed in, and nothing is shown to nobody (a request that met an ended session answers after the sign-in page opened). */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly session = inject(SessionStore);
  private readonly shown = signal<{
    personId: string;
    text: string;
    tone: ToastTone;
    link?: readonly string[];
  } | null>(null);
  /** The message shown to the person signed in now, with its tone. */
  readonly current = computed(() => {
    const shown = this.shown();
    return shown && shown.personId === this.session.person()?.id
      ? { text: shown.text, tone: shown.tone, link: shown.link }
      : null;
  });
  readonly message = computed(() => this.current()?.text ?? null);

  constructor() {
    inject(Router)
      .events.pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (event instanceof NavigationEnd) this.dismiss();
      });
  }

  /** Every caller so far reports a failure, so that is the default. */
  /** `link`: a route the toast offers as "Open" (a created issue). */
  show(text: string, tone: ToastTone = 'failure', link?: readonly string[]): void {
    const personId = this.session.person()?.id;
    if (personId) this.shown.set({ personId, text, tone, ...(link ? { link } : {}) });
  }

  dismiss(): void {
    this.shown.set(null);
  }
}
