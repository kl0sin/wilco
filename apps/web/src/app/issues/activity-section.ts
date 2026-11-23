import { Component, ElementRef, inject, input, output } from '@angular/core';
import type { HistoryEntry, ProjectField, Status } from '@wilco/contracts';
import { EntriesFoot } from '../ui/molecules/entries-foot';
import { foldOrderMoves } from './activity-fold';
import { ActivityList } from './activity-list';

/** The issue's history (issue-c frames 01 and 08): the heading, a lead that says the history is kept, and a page card (`.wl-card`) holding the list with "Show earlier changes" in its foot while there are more (no number: no totals). While a page is on its way the foot (`app-entries-foot`, shared with a project's settings changes) keeps its place, shows it is busy and, when the wait lasts, says "Loading earlier changes…" politely. Sends nothing itself. */
@Component({
  selector: 'app-activity-section',
  imports: [EntriesFoot, ActivityList],
  template: `
    <h2 i18n>Activity</h2>
    <p i18n>
      Every change is kept with who made it, when and how. Entries cannot be edited or deleted.
    </p>
    @if (entries().length || hasMore()) {
      <div class="wl-card box">
        <app-activity-list [entries]="entries()" [statuses]="statuses()" [fields]="fields()" />
        @if (hasMore()) {
          <app-entries-foot
            [busy]="loading()"
            busyLabel="Loading earlier changes…"
            i18n-busyLabel
            (more)="more.emit()"
            i18n
            >Show earlier changes</app-entries-foot
          >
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
  `,
})
export class ActivitySection {
  readonly entries = input.required<HistoryEntry[]>();
  readonly statuses = input.required<Status[]>();
  /** The project's custom fields, so a date or a text in a change reads as one. */
  readonly fields = input<readonly ProjectField[]>([]);
  readonly hasMore = input(false);
  /** A page of earlier changes is on its way. */
  readonly loading = input(false);
  readonly more = output();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** The row of the entry at this place in the list, to put focus on (the first of a page that arrived), or null. Order moves fold into the newest of their run (plan decision 40), so this is the first shown row from that entry on, or the row an entry there folded into. */
  row(index: number): HTMLElement | null {
    const entries = this.entries();
    const shown = foldOrderMoves(entries);
    const from = entries.slice(index).find((entry) => shown.includes(entry));
    // None shown from there on: those entries folded into the last row shown.
    const at = from ? shown.indexOf(from) : index < entries.length ? shown.length - 1 : -1;
    return this.host.querySelectorAll<HTMLElement>('ol > li')[at] ?? null;
  }
}
