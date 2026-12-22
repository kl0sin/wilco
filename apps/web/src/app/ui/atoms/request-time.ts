import { Component, input } from '@angular/core';
import { Icon } from './icon';
import { WholeKeys } from './whole-keys';

/** A request's one time in words (`requestTimeWords` in ui/format makes it). */
export interface RequestTimeWords {
  /** The whole words: "Reply due in 40 min", "Solve by Thu 16:00", "Reply 2 h late", "Waiting 2 days". */
  text: string;
  /** The short form a full card line takes ("Due in 40 min", "By Thu 16:00", "2 h late"); none for the waiting time. */
  short: string | null;
  /** `soon` from the clock's `soonAt` (orange), `late` from its `at` (the danger tint). */
  tone: 'plain' | 'soon' | 'late';
}

/** A request's one time as a chip (Customer Service design, "Keeping requests in sight"): plain while it waits or is on time; in its last quarter the orange ring and clock with the words in ink (orange words fail 4.5:1 at 12 px); once late the blocked chip's danger tint. `short` (or the `data-short` attribute a line that fits itself sets on it) takes the short form ("By Thu 16:00"); the waiting time has none. Both forms are drawn and one shown, so the board card can swap them without a render. */
@Component({
  selector: 'app-request-time',
  imports: [Icon, WholeKeys],
  host: { '[attr.data-tone]': 'time().tone', '[attr.data-short]': 'short() ? "" : null' },
  template: `<app-icon name="clock" [size]="12" /><span class="full"
      ><app-whole-keys [text]="time().text" /></span
    ><span class="short"><app-whole-keys [text]="time().short ?? time().text" /></span>`,
  styles: `
    :host {
      --soon-ring: inset 0 0 0 1px var(--accent);
      display: inline-flex;
      flex: none;
      align-items: center;
      gap: var(--space-6);
      min-block-size: var(--control-chip);
      padding: 0 var(--space-8);
      border-radius: var(--radius-pill);
      box-shadow: var(--ring-chip);
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      font-weight: var(--fw-semibold);
      color: var(--text2);
      white-space: nowrap;
    }
    app-icon {
      flex: none;
      color: var(--text3);
    }
    :host(:not([data-short])) .short,
    :host([data-short]) .full {
      display: none;
    }
    :host([data-tone='soon']) {
      color: var(--text);
      box-shadow: var(--soon-ring);
    }
    :host([data-tone='soon']) app-icon {
      color: var(--accent-mark);
    }
    :host([data-tone='late']) {
      background: var(--chip-danger-bg);
      box-shadow: none;
      color: var(--chip-danger-text);
    }
    :host([data-tone='late']) app-icon {
      color: var(--chip-danger-text);
    }
  `,
})
export class RequestTime {
  readonly time = input.required<RequestTimeWords>();
  readonly short = input(false);
}
