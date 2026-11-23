import { Component } from '@angular/core';

/** Three days gone of ten: the quiet picture of a sprint that is not there. */
const BARS = [true, true, true, false, false, false, false, false, false, false] as const;

/** The quiet sprint meter over a "no sprint" sentence (backlog-c frame 02, board-c-states frame 05): ten outlined bars, the first three filled in the past tone, no today and no words. Decorative: the sentence beside it says what is missing. One part for the backlog's empty sprint pane and the board's no-sprint state. */
@Component({
  selector: 'app-quiet-meter',
  host: { 'aria-hidden': 'true' },
  template: `
    @for (past of bars; track $index) {
      <span class="bar" [class.past]="past"></span>
    }
  `,
  styles: `
    :host {
      --quiet-meter-bar-width: 5px;
      --quiet-meter-bar-height: 22px;
      --quiet-meter-gap: 5px;
      --quiet-meter-ring: 1.5px;
      display: flex;
      align-items: flex-end;
      gap: var(--quiet-meter-gap);
    }
    .bar {
      inline-size: var(--quiet-meter-bar-width);
      block-size: var(--quiet-meter-bar-height);
      border-radius: var(--radius-bar);
      box-shadow: inset 0 0 0 var(--quiet-meter-ring) var(--meter-future);
    }
    .bar.past {
      background: var(--meter-past);
      box-shadow: none;
    }
  `,
})
export class QuietMeter {
  protected readonly bars = BARS;
}
