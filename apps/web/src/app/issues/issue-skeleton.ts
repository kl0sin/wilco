import { Component, input } from '@angular/core';

/** The issue page while it loads (issue-c-states frames 01 and 05): the key line, the title, the status pill, the Details rows, the description and two activity rows, as `.wl-skeleton` blocks that show only once the wait has lasted. Its parts take the page's grid areas (`head`, `rail`, `body`), so the page puts it inside its own layout and nothing jumps when the issue arrives. Under 640 it draws what the page shows there rather than frame 05's open rail: "Assigned to" on its own line and the closed Details with its two summary lines (frame 09, the owner's default; app-designed), and each entry's time under its sentence. Presentational; the page state around it hides it from screen readers and says "Loading the issue…". */
@Component({
  selector: 'app-issue-skeleton',
  host: { '[class.body-only]': "part() === 'body'" },
  template: `
    @if (part() === 'all') {
      <div class="head">
        <div class="key">
          <span class="wl-skeleton icon"></span><span class="wl-skeleton key-text"></span>
        </div>
        <span class="wl-skeleton title"></span>
        <div class="status">
          <span class="wl-skeleton pill"></span><span class="wl-skeleton assignee"></span>
        </div>
      </div>
    }
    <div class="rail wl-card">
      <span class="wl-skeleton rail-heading"></span>
      <div class="summary">
        <span class="wl-skeleton" [style.--w]="'82%'"></span
        ><span class="wl-skeleton" [style.--w]="'46%'"></span>
      </div>
      @for (width of rows; track $index) {
        <div class="row">
          <span class="wl-skeleton term"></span
          ><span class="wl-skeleton value" [style.--w]="width"></span>
        </div>
      }
    </div>
    <div class="body">
      <div class="wl-card description">
        <span class="wl-skeleton card-heading"></span>
        @for (width of lines; track $index) {
          <span class="wl-skeleton line" [style.--w]="width"></span>
        }
      </div>
      <div class="activity">
        <span class="wl-skeleton activity-heading"></span>
        <span class="wl-skeleton lead"></span>
        <div class="wl-card entries">
          @for (width of entries; track $index) {
            <div class="entry">
              <span class="wl-skeleton face"></span>
              <span class="text"
                ><span class="wl-skeleton sentence" [style.--w]="width"></span
                ><span class="wl-skeleton time"></span
              ></span>
            </div>
          }
        </div>
      </div>
    </div>
  `,
  styles: `
    /* The skeleton's parts sit on the page's grid; the sizes are frame 01's. */
    :host {
      display: contents;
      --issue-skeleton-icon: 14px;
      --issue-skeleton-key: 52px;
      --issue-skeleton-title: 28px;
      --issue-skeleton-pill: 116px;
      --issue-skeleton-assignee: 150px;
      --issue-skeleton-term: 64px;
      --issue-skeleton-heading: 90px;
      --issue-skeleton-activity: 80px;
      --issue-skeleton-time: 90px;
    }
    .head {
      grid-area: head;
      min-inline-size: 0;
    }
    /* Under a header drawn from a seed (issue preview design, "States"): no page state fades this in, so its cards wait out the busy delay themselves and flash nothing on a quick answer. */
    :host(.body-only) :is(.rail, .body) {
      animation: wl-fade-in var(--dur-base) var(--curve-out) var(--delay-busy) both;
    }
    .rail {
      grid-area: rail;
      min-inline-size: 0;
      padding: var(--space-16) var(--space-16) var(--space-14);
    }
    .body {
      grid-area: body;
      display: flex;
      flex-direction: column;
      gap: var(--space-36);
      min-inline-size: 0;
    }
    .wl-skeleton {
      display: block;
      block-size: var(--space-12);
    }
    .key,
    .status,
    .row,
    .entry,
    .text {
      display: flex;
      align-items: center;
    }
    .key {
      gap: var(--space-8);
      min-block-size: var(--space-20);
    }
    .icon {
      inline-size: var(--issue-skeleton-icon);
      block-size: var(--issue-skeleton-icon);
      border-radius: var(--radius-xs);
    }
    .key-text {
      inline-size: var(--issue-skeleton-key);
    }
    .title {
      inline-size: 72%;
      block-size: var(--issue-skeleton-title);
      margin-block-start: var(--space-14);
    }
    .status {
      gap: var(--space-12);
      margin-block-start: var(--space-16);
    }
    .pill {
      inline-size: var(--issue-skeleton-pill);
      block-size: var(--control-md);
      border-radius: var(--radius-pill);
    }
    .assignee {
      inline-size: var(--issue-skeleton-assignee);
      block-size: var(--space-14);
    }
    .rail-heading {
      inline-size: var(--issue-skeleton-term);
      block-size: var(--space-14);
      margin: var(--space-4) var(--space-8) var(--space-12);
    }
    /* The values start where the rail's own do: its 96 term column, 64 drawn and 32 to the value. */
    .row {
      gap: var(--space-32);
      min-block-size: var(--control-sm);
      padding: 0 var(--space-8);
    }
    .row + .row {
      margin-block-start: var(--space-2);
    }
    .term {
      inline-size: var(--issue-skeleton-term);
      block-size: var(--space-10);
    }
    .value,
    .line,
    .sentence,
    .summary > * {
      inline-size: var(--w);
    }
    .description {
      display: flex;
      flex-direction: column;
      gap: var(--space-10);
      padding: var(--space-18) var(--space-24) var(--space-24);
    }
    .card-heading {
      inline-size: var(--issue-skeleton-heading);
      block-size: var(--space-14);
      margin-block: var(--space-6) var(--space-6);
    }
    .activity-heading {
      inline-size: var(--issue-skeleton-activity);
      block-size: var(--space-16);
    }
    .lead {
      inline-size: 46%;
      margin-block: var(--space-10) var(--space-16);
    }
    .entry {
      gap: var(--space-12);
      padding: var(--space-14) var(--space-20);
    }
    .entry + .entry {
      box-shadow: var(--divider);
    }
    .face {
      flex-shrink: 0;
      inline-size: var(--space-24);
      block-size: var(--space-24);
      border-radius: var(--radius-round);
    }
    .text {
      flex: 1;
      gap: var(--space-12);
      min-inline-size: 0;
    }
    .sentence {
      flex: 0 1 auto;
    }
    .time {
      flex-shrink: 0;
      inline-size: var(--issue-skeleton-time);
      block-size: var(--space-10);
      margin-inline-start: auto;
    }
    .summary {
      display: none;
    }
    /* Under 640, as the page: Assigned to on its own line, Details closed (its 32 toggle and the summary's two 20 lines, padded 6 and 10), the time under the sentence. */
    @media (width < 640px) {
      .status,
      .text,
      .summary {
        flex-direction: column;
        align-items: flex-start;
        gap: var(--space-8);
      }
      .assignee {
        margin-block: var(--space-4);
      }
      .rail {
        padding: var(--space-6) var(--space-16) var(--space-10);
      }
      .rail-heading {
        margin-block: var(--space-10) var(--space-8);
        margin-inline: var(--space-6) 0;
      }
      .row {
        display: none;
      }
      .summary {
        display: flex;
        gap: var(--space-6);
        padding: var(--space-4) 0 var(--space-4) var(--space-20);
      }
      .summary > * {
        margin-block: var(--space-4);
      }
      .description {
        padding: var(--space-16);
      }
      .entry {
        padding-inline: var(--space-16);
      }
      .time {
        margin-inline-start: 0;
      }
    }
    /* The same narrow look in a preview, by its frame's width: the page keeps the window's rule (issue preview plan, task 1b.4). */
    @container frame (width < 640px) {
      .status,
      .text,
      .summary {
        flex-direction: column;
        align-items: flex-start;
        gap: var(--space-8);
      }
      .assignee {
        margin-block: var(--space-4);
      }
      .rail {
        padding: var(--space-6) var(--space-16) var(--space-10);
      }
      .rail-heading {
        margin-block: var(--space-10) var(--space-8);
        margin-inline: var(--space-6) 0;
      }
      .row {
        display: none;
      }
      .summary {
        display: flex;
        gap: var(--space-6);
        padding: var(--space-4) 0 var(--space-4) var(--space-20);
      }
      .summary > * {
        margin-block: var(--space-4);
      }
      .description {
        padding: var(--space-16);
      }
      .entry {
        padding-inline: var(--space-16);
      }
      .time {
        margin-inline-start: 0;
      }
    }
  `,
})
export class IssueSkeleton {
  /** The whole page, or only what stands under the header (`'body'`): Details, the description and Activity, under a header drawn from a seed (issue preview design, call 34). */
  readonly part = input<'all' | 'body'>('all');
  /** The widths of the values in the rail's eight rows, the description's lines and the two activity rows, as frame 01 draws them. */
  protected readonly rows = ['40%', '46%', '38%', '30%', '38%', '17%', '50%', '30%'];
  protected readonly lines = ['92%', '84%', '60%'];
  protected readonly entries = ['50%', '35%'];
}
