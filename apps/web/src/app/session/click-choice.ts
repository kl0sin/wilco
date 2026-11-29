import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { ToastService } from '../toasts/toast.service';
import { SessionStore } from './session.store';

/** What a plain click on an issue does (issue preview design, "The click setting"). */
export type ClickChoiceValue = 'preview' | 'page';

const PREFIX = 'wilco.click:';

/**
 * Each person's "A click on an issue" (issue preview design, "The click setting"; call 6): kept in this browser as the theme is, `localStorage['wilco.click:<person id>'] = 'page'`, absent for the default "Shows a preview". Read for the person signed in now, so a second person in the same browser keeps their own; followed across tabs by the `storage` event; every access in try/catch, so a blocked storage reads the default and changes nothing. Imported only by lazy code (the openers' gesture, the frame's head, the command menu's rows), never by the shell.
 */
@Injectable({ providedIn: 'root' })
export class ClickChoice {
  private readonly session = inject(SessionStore);
  private readonly toasts = inject(ToastService);
  /** Bumped by a change here or in another tab, so the value is read again. */
  private readonly changes = signal(0);
  readonly value = computed<ClickChoiceValue>(() => {
    this.changes();
    const id = this.session.person()?.id;
    if (!id) return 'preview';
    try {
      return localStorage.getItem(PREFIX + id) === 'page' ? 'page' : 'preview';
    } catch {
      return 'preview';
    }
  });

  constructor() {
    const seen = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith(PREFIX)) this.changes.update((n) => n + 1);
    };
    globalThis.addEventListener?.('storage', seen);
    inject(DestroyRef).onDestroy(() => globalThis.removeEventListener?.('storage', seen));
  }

  /** Keeps `to` for the person signed in; nothing without one. */
  set(to: ClickChoiceValue): void {
    const id = this.session.person()?.id;
    if (!id) return;
    try {
      if (to === 'page') localStorage.setItem(PREFIX + id, 'page');
      else localStorage.removeItem(PREFIX + id);
    } catch {
      // Blocked storage: the default stays.
    }
    this.changes.update((n) => n + 1);
  }

  /** A person's change, from a frame's menu or the command menu: kept, then said in the done toast with Undo, which puts the last value back and takes the toast away. */
  change(to: ClickChoiceValue): void {
    const was = this.value();
    if (to === was) return;
    this.set(to);
    this.toasts.show(
      to === 'page'
        ? $localize`A click on an issue now opens its page. Space or Alt-click still shows the preview.`
        : $localize`A click on an issue now shows a preview.`,
      'done',
      undefined,
      {
        label: $localize`Undo`,
        run: () => {
          this.set(was);
          this.toasts.dismiss();
        },
      },
    );
  }
}
