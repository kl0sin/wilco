import { DOCUMENT, DestroyRef, Injectable, inject, type Injector } from '@angular/core';

/** How long the region stays empty before a sentence is put in: a region that changes from one text to the same text, or is filled in the task that created it, is often not spoken. */
export const ANNOUNCE_DELAY_MS = 100;

/** The id of the region: a modal dialog names it in its `aria-owns`, so what is said while the rest of the page is hidden from screen readers is still heard. */
export const ANNOUNCER_ID = 'wl-announcer';

/** The app's one polite live region, appended to the body on first use and taken away with the app. Hand-written instead of CDK's LiveAnnouncer, which costs about 8 kB of the initial bundle even when loaded lazily. */
@Injectable({ providedIn: 'root' })
class Announcer {
  private readonly document = inject(DOCUMENT);
  private region: HTMLElement | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timer);
      this.region?.remove();
    });
  }

  /** The region, appended now if nothing was said yet. */
  ensure(): HTMLElement {
    return (this.region ??= this.append());
  }

  say(text: string, stillWanted: () => boolean): void {
    const region = this.ensure();
    region.textContent = '';
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (stillWanted()) region.textContent = text;
    }, ANNOUNCE_DELAY_MS);
  }

  private append(): HTMLElement {
    const region = this.document.createElement('div');
    region.setAttribute('aria-live', 'polite');
    region.setAttribute('aria-atomic', 'true');
    region.className = 'tw:sr-only';
    region.id = ANNOUNCER_ID;
    this.document.body.append(region);
    return region;
  }
}

/** Says `text` politely, for sentences that are only said now and then (a busy label after a wait, an error on a field that already has focus). Nothing is said when `stillWanted` has turned false by the time the sentence is due (the wait ended, the part went away), and a newer sentence replaces one that is still due. */
export function announcePolitely(
  injector: Injector,
  text: string,
  stillWanted: () => boolean = () => true,
): void {
  injector.get(Announcer).say(text, stillWanted);
}

/** Puts the region in the page if it is not there yet and answers its id, for an `aria-modal` dialog's `aria-owns`. */
export function announcerId(injector: Injector): string {
  return injector.get(Announcer).ensure().id;
}
