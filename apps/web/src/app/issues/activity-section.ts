import { Component, input, output } from '@angular/core';
import type { HistoryEntry, Status } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { ActivityList } from './activity-list';

/** The issue's history under its heading and lead, with "Show earlier changes" while there are more. Sends nothing itself. */
@Component({
  selector: 'app-activity-section',
  imports: [ButtonDirective, ActivityList],
  template: `
    <h2 i18n>Activity</h2>
    <p class="wl-lead" i18n>
      Every change is kept with who made it, when and how. Entries cannot be edited or deleted.
    </p>
    <div class="card">
      <app-activity-list [entries]="entries()" [statuses]="statuses()" />
    </div>
    @if (hasMore()) {
      <button type="button" class="more" appButton="line" size="md" (click)="more.emit()" i18n>
        Show earlier changes
      </button>
    }
  `,
  styles: `
    /* The page's grid places the section; inside it the parts keep milestone 3's 12 apart until the activity's own Beacon task. */
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      min-inline-size: 0;
    }
    h2 {
      margin: 0;
      font-size: var(--fs-body);
      font-weight: var(--fw-semibold);
    }
    .more {
      align-self: flex-start;
    }
  `,
})
export class ActivitySection {
  readonly entries = input.required<HistoryEntry[]>();
  readonly statuses = input.required<Status[]>();
  readonly hasMore = input(false);
  readonly more = output();
}
