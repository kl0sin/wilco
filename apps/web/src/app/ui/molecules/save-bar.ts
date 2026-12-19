import {
  Component,
  DOCUMENT,
  ElementRef,
  Injector,
  effect,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { announcePolitely } from '../atoms/announce';
import { ButtonDirective } from '../atoms/button';
import { Icon } from '../atoms/icon';
import { Enter, Leave } from '../atoms/enter-leave';
import { reducedMotion } from '../atoms/reduced-motion';
import { liftToast } from '../atoms/toast-clear';

/** Save and Discard for a draft (docs/design/design-system.md 5.5 Save bar, settings-controls frame 04, settings-general frames 03 to 05): a region named "Unsaved changes" with the orange dot (the page's one accent while there is something to save), Save (ink) and Discard (line), sticky at the bottom of the form column; after a save the region is named "Changes saved". While it is in sight it lifts the app's toast above itself (`--toast-lift` on the root: the distance from the bottom of the window to the bar's top), so a failure said in a toast never hides Save and Discard (app-designed). While it is stuck at the window's bottom it also sets `--save-bar-cover`, the root's scroll padding, so what focus brings into view stops above it (WCAG 2.2 2.4.11). It enters with `wl-enter` and leaves with `wl-exit`, instant under reduced motion. After a save it stays until the next edit: Save `aria-disabled` and still focused, "Saved" beside it (the inline confirmation of 4.2, a new element for each save, said politely), Discard gone. Busy keeps Save's width with its spinner and holds Discard. With `savedWords` (code settings setup design, "Save that ends the steps"), a save leaves those words in the label's place instead of "Saved", and they take the focus. */
@Component({
  selector: 'app-save-bar',
  imports: [Enter, Leave, ButtonDirective, Icon],
  template: `
    @if (dirty() || saved()) {
      <div
        #bar
        class="bar"
        role="region"
        [attr.aria-label]="dirty() ? unsavedName : savedName"
        [appEnter]="'wl-enter'"
        [appLeave]="'wl-exit'"
      >
        @if (dirty()) {
          <span class="label"
            ><span class="dot"></span><ng-container i18n>Unsaved changes</ng-container></span
          >
        } @else if (savedWords(); as words) {
          <span #words class="label words" tabindex="-1"
            ><app-icon name="check" [size]="12" />{{ words }}</span
          >
        }
        <div class="actions">
          <button
            type="button"
            appButton="ink"
            [busy]="busy()"
            busyLabel="Saving…"
            i18n-busyLabel
            [unavailable]="!dirty()"
            (click)="save.emit()"
            i18n
          >
            Save
          </button>
          @if (dirty()) {
            <button type="button" appButton [unavailable]="busy()" (click)="discard.emit()" i18n>
              Discard
            </button>
          } @else if (!savedWords()) {
            <span class="saved" [appEnter]="'wl-enter'"
              ><app-icon name="check" [size]="12" /><ng-container i18n>Saved</ng-container></span
            >
          }
        </div>
      </div>
    }
  `,
  styles: `
    :host {
      position: sticky;
      inset-block-end: var(--space-16);
      z-index: var(--z-sticky);
      display: block;
    }
    .bar {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--space-10) var(--space-12);
      margin-block-start: var(--space-16);
      padding-block: var(--space-10);
      padding-inline: var(--space-18) var(--space-10);
      border-radius: var(--radius-panel);
      background: var(--card);
      box-shadow: var(--ring-hairline), var(--toast-shadow);
    }
    .label {
      flex: 1 1 auto;
      display: flex;
      align-items: center;
      gap: var(--space-8);
      min-inline-size: 0;
      font-weight: var(--fw-semibold);
    }
    .dot {
      --save-dot: 8px;
      flex-shrink: 0;
      inline-size: var(--save-dot);
      block-size: var(--save-dot);
      border-radius: var(--radius-round);
      background: var(--accent);
    }
    /* The words after a save that changed what happens from now on: in the label's place, in the reading ink, the check on their first line. They take the focus, so they say themselves. */
    .words {
      /* Narrower than this, the words take their own line above Save. */
      --saved-words: 14rem;
      flex-basis: var(--saved-words);
      align-items: flex-start;
      gap: var(--space-6);
      font-weight: var(--fw-regular);
      color: var(--text2);
    }
    .words app-icon {
      flex: none;
      margin-block-start: calc((var(--lh-body) - var(--space-12)) / 2);
      color: var(--chip-ok);
    }
    .words:focus {
      outline: none;
    }
    .actions {
      display: flex;
      align-items: center;
      gap: var(--space-10);
      margin-inline-start: auto;
    }
    /* Save and Discard stand in the room the root's scroll padding leaves for the bar: taking focus there, they count as in view, so the page does not jump to its end. */
    .actions > button {
      scroll-margin-block: var(--save-bar-cover) calc(-1 * var(--save-bar-cover));
    }
    .saved {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      font-size: var(--fs-small);
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
    .saved app-icon {
      color: var(--chip-ok);
    }
    @media (width < 640px) {
      .bar {
        padding: var(--space-10);
      }
      .label {
        flex-basis: 100%;
      }
      .actions {
        flex: 1 1 100%;
      }
      .actions > button {
        flex: 1;
      }
    }
  `,
})
export class SaveBar {
  readonly dirty = input.required<boolean>();
  readonly busy = input(false);
  /** The last save worked and nothing changed since: the bar stays with "Saved". */
  readonly saved = input(false);
  /** After a save that changes what happens from now on (Settings › Code's first repositories): these words stand in the label's place instead of "Saved" and take the focus. */
  readonly savedWords = input<string | null>(null);
  readonly save = output<void>();
  readonly discard = output<void>();

  protected readonly unsavedName = $localize`Unsaved changes`;
  protected readonly savedName = $localize`Changes saved`;
  private readonly bar = viewChild<ElementRef<HTMLElement>>('bar');
  private readonly words = viewChild<ElementRef<HTMLElement>>('words');

  constructor() {
    const injector = inject(Injector);
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const root = inject(DOCUMENT).documentElement;
    const view = inject(DOCUMENT).defaultView;
    const cover = (px: number) =>
      px
        ? root.style.setProperty('--save-bar-cover', `${px}px`)
        : root.style.removeProperty('--save-bar-cover');
    effect((onCleanup) => {
      const bar = this.bar()?.nativeElement;
      if (!bar || !view || typeof ResizeObserver !== 'function') return;
      // The sticky offset from the window's bottom: held there, the part is stuck.
      const inset = parseFloat(view.getComputedStyle(host).bottom) || 0;
      let entered = false;
      // How far the bar's top is from the bottom of the window while it is in sight: sticky at the bottom, or still in the page above it.
      const place = () => {
        const { top, bottom } = bar.getBoundingClientRect();
        const lift = top < view.innerHeight && bottom > 0 ? Math.ceil(view.innerHeight - top) : 0;
        liftToast(root, this, lift);
        // Stuck at the bottom, it covers the window's bottom up to its top: the root's scroll padding (base.css) keeps what focus brings into view that far up and the bar's own gap more, ring and all (WCAG 2.2 2.4.11). Resting in the page, it covers nothing. The part is measured, not the bar, whose box moves while it enters.
        const at = host.getBoundingClientRect();
        const stuck = at.top < view.innerHeight && at.bottom > view.innerHeight - inset - 1;
        cover(stuck ? Math.ceil(view.innerHeight - at.top + inset) : 0);
        // Entering stuck over the control just changed (a box ticked with Space near the window's bottom), it moves the page up just enough that the control stays above it (save-bar-space prototype, owner 2026-12-14). A control already in sight above it does not move.
        if (entered) return;
        entered = true;
        const focused = host.ownerDocument.activeElement;
        if (
          stuck &&
          focused instanceof HTMLElement &&
          focused !== focused.ownerDocument.body &&
          !host.contains(focused)
        )
          focused.scrollIntoView({
            block: 'nearest',
            behavior: reducedMotion() ? 'instant' : 'smooth',
          });
      };
      const observer = new ResizeObserver(place);
      observer.observe(bar);
      // A change of the page above it (a group opened or closed) sticks or frees it without a scroll or a change of its size.
      const held =
        typeof IntersectionObserver === 'function'
          ? new IntersectionObserver(place, {
              rootMargin: `0px 0px ${-inset - 1}px 0px`,
              threshold: 1,
            })
          : null;
      held?.observe(host);
      view.addEventListener('scroll', place, { passive: true, capture: true });
      view.addEventListener('resize', place, { passive: true });
      onCleanup(() => {
        observer.disconnect();
        held?.disconnect();
        view.removeEventListener('scroll', place, { capture: true });
        view.removeEventListener('resize', place);
        liftToast(root, this, null);
        cover(0);
      });
    });
    effect(() => {
      // The words say themselves when they take the focus.
      const words = this.words()?.nativeElement;
      if (words) words.focus({ preventScroll: true });
      else if (this.saved() && !this.dirty())
        announcePolitely(injector, $localize`Saved`, () => this.saved() && !this.dirty());
    });
  }
}
