import { ApplicationRef, Component, ElementRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { Toasts } from './toasts/toasts';
import { TopBar } from './shell/top-bar';

@Component({
  imports: [RouterOutlet, TopBar, Toasts],
  selector: 'app-root',
  templateUrl: './app.html',
})
export class App {
  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const app = inject(ApplicationRef);
    let path: string | null = null;
    let navigations = 0;
    // Screen readers do not announce a new page in a single-page app: after each move to another page (not the first load, not a change of the query alone) focus goes to the page's heading once it has loaded, or to the main landmark when it has none.
    inject(Router)
      .events.pipe(takeUntilDestroyed())
      .subscribe(async (event) => {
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
        const target = main?.querySelector<HTMLElement>('h1') ?? main;
        if (!target) return;
        if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
        target.focus();
      });
  }
}
