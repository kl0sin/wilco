import { Component, input } from '@angular/core';
import type { EpicRef } from '@wilco/contracts';
import { EpicTag } from '../ui/atoms/epic-tag';

/** The Showing line of the board and the issue list while they show one epic alone (epics design, "The web: the board and the issue list"): the words, then the epic's tag, its name wrapping beside them when the line is narrow; the name said once, the tag being hidden from screen readers. Its type is the summary's own (ui/atoms/result-summary.ts), so the line looks the same wherever it sits. */
@Component({
  selector: 'app-epic-shown',
  imports: [EpicTag],
  host: { class: 'epic-shown' },
  template: `<ng-container i18n
    >Showing the issues of <app-epic-tag [epic]="epic()" /><span class="tw:sr-only">{{
      epic().title
    }}</span></ng-container
  >`,
  styles: `
    /* The tag is 2 px taller than a line of the words: it reaches 1 over each side, so its first line stands level with them. */
    :host {
      --tag-over: calc((var(--control-tag) - var(--lh-small)) / 2);
      display: inline-flex;
      align-items: flex-start;
      gap: var(--space-6);
      min-inline-size: 0;
      max-inline-size: 100%;
      white-space: nowrap; /* the words; the tag's name wraps */
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      padding-block: var(--tag-over);
      color: var(--text2);
    }
    app-epic-tag {
      margin-block: calc(-1 * var(--tag-over));
    }
  `,
})
export class EpicShown {
  readonly epic = input.required<EpicRef>();
}
