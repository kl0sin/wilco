import { ApplicationRef, Component, DestroyRef, ElementRef, computed, inject } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { Toasts } from './toasts/toasts';
import { Sidebar } from './shell/sidebar';
import { SessionStore } from './session/session.store';
import { focusHeading } from './ui/atoms/focus-heading';

@Component({
  imports: [RouterOutlet, Sidebar, Toasts],
  selector: 'app-root',
  templateUrl: './app.html',
  host: { '[class.signed-in]': 'signedIn()' },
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
      /* The same inset on every side, the sidebar's included: the sheet never touches the rail's contents (the owner, 2026-12-01). */
      margin: var(--sheet-inset);
      border-radius: var(--radius-sheet);
      background: var(--canvas);
      box-shadow: var(--sheet-shadow);
      container: sheet / inline-size;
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
  protected readonly signedIn = computed(() => this.person() !== null);
  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const app = inject(ApplicationRef);
    let path: string | null = null;
    let navigations = 0;
    // Screen readers do not announce a new page in a single-page app: after each move to another page (not the first load, not a change of the query alone) focus goes to the page's heading once it has loaded, or to the main landmark when it has none.
    // A plain subscription ended with DestroyRef, not takeUntilDestroyed: the eager files import nothing of rxjs-interop, which would otherwise ride in the initial bundle.
    const navigated = inject(Router).events.subscribe(async (event) => {
      if (!(event instanceof NavigationEnd)) return;
      const next = event.urlAfterRedirects.split(/[?#]/)[0] ?? '';
      const first = path === null;
      const same = next === path;
      path = next;
      if (first || same) return;
      const n = ++navigations;
      const before = document.activeElement;
      await app.whenStable();
      const now = document.activeElement;
      // A later navigation took over, or the person (or the page) put focus somewhere meanwhile.
      if (n !== navigations || (now !== before && now !== document.body && now !== null)) return;
      const main = host.querySelector('main');
      if (main) focusHeading(main);
    });
    inject(DestroyRef).onDestroy(() => navigated.unsubscribe());
  }
}
