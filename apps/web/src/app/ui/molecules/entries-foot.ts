import { Component, Injector, effect, inject, input, output } from '@angular/core';
import { announcePolitely } from '../atoms/announce';
import { BUSY_DELAY_MS } from '../atoms/button';
import { LinkDirective } from '../atoms/link';

/** The foot of a history card (`.wl-entries`, entries.css): a full-width hairline over one text button with the words projected ("Show earlier changes", no number: no totals), which asks for `more`. While `busy` (a page on its way) it keeps its place and its focus, says so with `aria-busy` and a spinner before the words, asks nothing a second time, and once the wait has lasted (`--delay-busy`) says `busyLabel` politely, as a busy button does. The issue's activity and a project's settings changes use it; what a failed page says, and where focus goes after one arrived, is the page's. */
@Component({
  selector: 'app-entries-foot',
  imports: [LinkDirective],
  host: { class: 'wl-entries-foot' },
  template: `
    <button type="button" appLink [attr.aria-busy]="busy() ? 'true' : null" (click)="ask()">
      @if (busy()) {
        <span class="wl-spinner" aria-hidden="true"></span>
      }
      <ng-content />
    </button>
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class EntriesFoot {
  readonly busy = input(false);
  /** What is said once the wait lasts ("Loading earlier changes…"). */
  readonly busyLabel = input.required<string>();
  readonly more = output();

  constructor() {
    const injector = inject(Injector);
    effect((onCleanup) => {
      if (!this.busy()) return;
      const label = this.busyLabel();
      const timer = setTimeout(
        () => announcePolitely(injector, label, () => this.busy()),
        BUSY_DELAY_MS,
      );
      onCleanup(() => clearTimeout(timer));
    });
  }

  protected ask(): void {
    if (!this.busy()) this.more.emit();
  }
}
