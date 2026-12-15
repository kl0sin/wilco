import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { SessionStore } from '../session/session.store';

/** A failure interrupts (role="alert"); a confirmation such as "FLT-449 moved" waits its turn (role="status"). */
export type ToastTone = 'failure' | 'done';
/** A button the toast offers before Dismiss (Undo after a move): it lives as long as the toast and its message. */
export interface ToastAction {
  label: string;
  run: () => void;
}
/** The words as parts, a file's name in bold ("Deleted **pad-sizes.csv**"); `text` stays their plain join. */
export interface ToastPart {
  text: string;
  bold?: boolean;
}

/** One message at a time; a new one replaces the last. A message belongs to the page and the person it was shown for: every completed navigation clears it, it shows only while that person is signed in, and nothing is shown to nobody (a request that met an ended session answers after the sign-in page opened). */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly session = inject(SessionStore);
  private readonly shown = signal<{
    personId: string;
    text: string;
    tone: ToastTone;
    link?: readonly string[];
    action?: ToastAction | undefined;
    mono?: string;
    parts?: readonly ToastPart[];
  } | null>(null);
  /** The message shown to the person signed in now, with its tone. */
  readonly current = computed(() => {
    const shown = this.shown();
    return shown && shown.personId === this.session.person()?.id
      ? {
          text: shown.text,
          tone: shown.tone,
          link: shown.link,
          action: shown.action,
          mono: shown.mono,
          parts: shown.parts,
        }
      : null;
  });
  readonly message = computed(() => this.current()?.text ?? null);
  /** The toast as the store holds it: the same object until another toast, a withdraw or a dismiss takes its place. `current()` is built again whenever the session's person is (every read of /me), so a late answer checks this, not `current()`, to see whether its toast still stands. */
  readonly standing = this.shown.asReadonly();

  constructor() {
    // Ended with DestroyRef, not takeUntilDestroyed, which would bring rxjs-interop into the initial bundle (App's note).
    const navigated = inject(Router).events.subscribe((event) => {
      if (event instanceof NavigationEnd) this.dismiss();
    });
    inject(DestroyRef).onDestroy(() => navigated.unsubscribe());
  }

  /** Every caller so far reports a failure, so that is the default. */
  /** `link`: a route the toast offers as "Open" (a created issue); `action`: a button such as Undo; `mono`: a name said after the text in the mono face (a branch name); `parts`: the text drawn in parts, a name in bold. */
  show(
    text: string,
    tone: ToastTone = 'failure',
    link?: readonly string[],
    action?: ToastAction,
    mono?: string,
    parts?: readonly ToastPart[],
  ): void {
    const personId = this.session.person()?.id;
    if (personId)
      this.shown.set({
        personId,
        text,
        tone,
        ...(link ? { link } : {}),
        ...(action ? { action } : {}),
        ...(mono ? { mono } : {}),
        ...(parts ? { parts } : {}),
      });
  }

  /** Takes the action back and keeps the message (a later move makes an Undo untrue). */
  withdraw(): void {
    this.shown.update((shown) => (shown?.action ? { ...shown, action: undefined } : shown));
  }

  dismiss(): void {
    this.shown.set(null);
  }
}
