import { Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { SessionStore } from '../session/session.store';

/**
 * One error message at a time; a new one replaces the last. A message belongs to the page and the person it was shown
 * for: every completed navigation clears it, it shows only while that person is signed in, and nothing is shown to
 * nobody (a request that met an ended session answers after the sign-in page opened).
 */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly session = inject(SessionStore);
  private readonly shown = signal<{ personId: string; text: string } | null>(null);
  readonly message = computed(() => {
    const shown = this.shown();
    return shown && shown.personId === this.session.person()?.id ? shown.text : null;
  });

  constructor() {
    inject(Router)
      .events.pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (event instanceof NavigationEnd) this.dismiss();
      });
  }

  show(text: string): void {
    const personId = this.session.person()?.id;
    if (personId) this.shown.set({ personId, text });
  }

  dismiss(): void {
    this.shown.set(null);
  }
}
