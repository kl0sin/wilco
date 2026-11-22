import { Component, ElementRef, Injector, effect, inject, input, output } from '@angular/core';
import type { HistoryEntry, Status } from '@wilco/contracts';
import { announcePolitely } from '../ui/atoms/announce';
import { BUSY_DELAY_MS } from '../ui/atoms/button';
import { LinkDirective } from '../ui/atoms/link';
import { ActivityList } from './activity-list';

const LOADING = $localize`Loading earlier changes…`;

/** The issue's history (issue-c frames 01 and 08): the heading, a lead that says the history is kept, and a page card (`.wl-card`) holding the list with "Show earlier changes" in its foot while there are more (no number: no totals). While a page is on its way and the wait lasts, it says "Loading earlier changes…" politely, as a busy button would. Sends nothing itself. */
@Component({
  selector: 'app-activity-section',
  imports: [LinkDirective, ActivityList],
  template: `
    <h2 i18n>Activity</h2>
    <p i18n>
      Every change is kept with who made it, when and how. Entries cannot be edited or deleted.
    </p>
    @if (entries().length || hasMore()) {
      <div class="wl-card box">
        <app-activity-list [entries]="entries()" [statuses]="statuses()" />
        @if (hasMore()) {
          <div class="foot">
            <button type="button" appLink (click)="more.emit()" i18n>Show earlier changes</button>
          </div>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }
    h2 {
      margin: 0;
      font-size: var(--fs-name);
      line-height: var(--lh-name);
      font-weight: var(--fw-semibold);
    }
    p {
      margin: var(--space-8) 0 var(--space-16);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .box {
      overflow: hidden;
    }
    /* The foot under a full-width hairline: the row divider. */
    .foot {
      padding: var(--space-8) var(--space-12);
      box-shadow: var(--divider);
    }
    .foot button {
      --link-pad: var(--space-6) var(--space-8);
    }
  `,
})
export class ActivitySection {
  readonly entries = input.required<HistoryEntry[]>();
  readonly statuses = input.required<Status[]>();
  readonly hasMore = input(false);
  /** A page of earlier changes is on its way. */
  readonly loading = input(false);
  readonly more = output();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    const injector = inject(Injector);
    effect((onCleanup) => {
      if (!this.loading()) return;
      const timer = setTimeout(
        () => announcePolitely(injector, LOADING, () => this.loading()),
        BUSY_DELAY_MS,
      );
      onCleanup(() => clearTimeout(timer));
    });
  }

  /** The row of the entry at this place in the list, to put focus on (the first of a page that arrived), or null. */
  row(index: number): HTMLElement | null {
    return this.host.querySelectorAll<HTMLElement>('ol > li')[index] ?? null;
  }
}
