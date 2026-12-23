import {
  ApplicationRef,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
} from '@angular/core';
import { NavigationEnd, NavigationStart, Router, RouterOutlet } from '@angular/router';
import { Toasts } from './toasts/toasts';
import { Sidebar } from './shell/sidebar';
import { SessionStore } from './session/session.store';
import { focusHeading } from './ui/atoms/focus-heading';
import { HelpPane } from './help/help-pane';
import { HelpStore } from './help/help.store';
import { ToastService } from './toasts/toast.service';
import { bareRoute } from './shell/current-url';

@Component({
  imports: [RouterOutlet, Sidebar, Toasts, HelpPane],
  selector: 'app-root',
  templateUrl: './app.html',
  host: { '[class.signed-in]': 'signedIn()', '(document:keydown)': 'help.key($event)' },
  styles: `
    /* The shell (design 2026-11-23): signed in, the sidebar on the rail and the page as one inset sheet; the document scrolls, so sticky parts, the save bar and the toasts keep working. Under 900 px the slim top line sits above the sheet. The sheet is the container the reading pages measure. */
    :host {
      display: block;
      min-block-size: 100dvh;
    }
    :host(.signed-in) {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      align-items: start;
      background: var(--rail);
    }
    :host(.signed-in) main {
      box-sizing: border-box;
      min-block-size: calc(100dvh - 2 * var(--sheet-inset));
      margin: var(--sheet-inset) var(--sheet-inset) var(--sheet-inset) 0;
      border-radius: var(--radius-sheet);
      background: var(--canvas);
      box-shadow: var(--sheet-shadow);
      container: sheet / inline-size;
    }
    /* 900 px and wider: the sheet lies over the sidebar, which keeps its full width under it (sidebar polish, Glide). While the fold glides, the page is moved by transform and draws the sheet's fill as a layer longer by the fold, and the sheet clips only its right side, round like its corners: its right edge stays at its inset while its left edge follows the rail. The page never scrolls sideways meanwhile. */
    @media not (width < 900px) {
      :host(.signed-in) {
        overflow-x: clip;
      }
      :host(.signed-in) main {
        z-index: var(--z-content);
      }
      :host(.signed-in) main.wl-gliding {
        --glide-reach: -400px;
        --glide-edge: -2px;
        --glide-round: calc(var(--radius-sheet) + 2px);
        background: none;
        box-shadow: none;
        clip-path: inset(
          var(--glide-edge) var(--glide-edge) var(--glide-edge) var(--glide-reach) round 0
            var(--glide-round) var(--glide-round) 0
        );
      }
      :host(.signed-in) main.wl-gliding .wl-page {
        position: relative;
      }
      :host(.signed-in) main.wl-gliding .wl-page::before {
        --fill-z: -1;
        content: '';
        position: absolute;
        inset-block-start: 0;
        inset-inline: 0 calc((var(--sidebar-width) - var(--sidebar-collapsed)) * -1);
        z-index: var(--fill-z);
        min-block-size: calc(100dvh - 2 * var(--sheet-inset));
        block-size: 100%;
        border-radius: var(--radius-sheet);
        background: var(--canvas);
        box-shadow: var(--sheet-shadow);
      }
    }
    /* The toast's words when its chunk could not be loaded (app.html). */
    .toast-line {
      position: fixed;
      inset-inline: 0;
      bottom: var(--space-24);
      z-index: var(--z-toast);
      width: max-content;
      max-width: calc(100vw - 2 * var(--gutter-narrow));
      margin: 0 auto;
      padding: var(--space-8) var(--space-16);
      border-radius: var(--radius-pill);
      background: var(--ink);
      color: var(--on-ink);
    }
    @media (width < 900px) {
      :host(.signed-in) {
        grid-template-columns: minmax(0, 1fr);
      }
      :host(.signed-in) main {
        min-block-size: calc(100dvh - var(--control-xxl) - var(--sheet-inset));
        margin: 0 var(--sheet-inset) var(--sheet-inset);
      }
    }
  `,
})
export class App {
  private readonly person = inject(SessionStore).person;
  /** A page that stands alone (/connect/done) is drawn as the signed-out pages are: the wordmark, no sidebar, no sheet. */
  protected readonly bare = bareRoute();
  protected readonly signedIn = computed(() => this.person() !== null && !this.bare());
  protected readonly help = inject(HelpStore);
  protected readonly toasts = inject(ToastService).current;
  /** The screen's help docked beside the page, where the sheet holds it and 512 px of page (HelpStore.fit). */
  protected readonly helpOpen = computed(
    () => this.signedIn() && this.help.wide() && this.help.pane() !== null,
  );
  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const app = inject(ApplicationRef);
    let path: string | null = null;
    let navigations = 0;
    let back = false;
    // Screen readers do not announce a new page in a single-page app: after each move to another page (not the first load, not a change of the query alone) focus goes to the page's heading once it has loaded, or to the main landmark when it has none.
    // A plain subscription ended with DestroyRef, not takeUntilDestroyed: the eager files import nothing of rxjs-interop, which would otherwise ride in the initial bundle.
    const navigated = inject(Router).events.subscribe(async (event) => {
      if (event instanceof NavigationStart) back = event.navigationTrigger === 'popstate';
      if (!(event instanceof NavigationEnd)) return;
      const next = event.urlAfterRedirects.split(/[?#]/)[0] ?? '';
      const first = path === null;
      const same = next === path;
      path = next;
      if (first || same) return;
      // A new page opens at its top from its first paint, its skeleton, not at the place the page before was scrolled to; its heading takes the focus without a scroll (minors round 3, review-skeletons minor 13). Back and Forward leave the place to the browser and to the page that gives its own back (list-spot.ts).
      const fresh = !back;
      if (fresh) window.scrollTo(0, 0);
      const n = ++navigations;
      const before = document.activeElement;
      await app.whenStable();
      const now = document.activeElement;
      // A later navigation took over, or the person (or the page) put focus somewhere meanwhile.
      if (n !== navigations || (now !== before && now !== document.body && now !== null)) return;
      const main = host.querySelector('main');
      if (main) focusHeading(main, fresh ? { preventScroll: true } : undefined);
    });
    // The sheet's width tells the help whether its pane fits beside the page: the window and the sidebar (open, folded, the slide-over) both change it.
    let sheet: ResizeObserver | undefined;
    afterNextRender(() => {
      const main = host.querySelector('main');
      if (!main || typeof ResizeObserver === 'undefined') return;
      sheet = new ResizeObserver(([entry]) => {
        if (entry) this.help.fit(entry.contentRect.width);
      });
      sheet.observe(main);
    });
    inject(DestroyRef).onDestroy(() => {
      navigated.unsubscribe();
      sheet?.disconnect();
    });
  }
}
