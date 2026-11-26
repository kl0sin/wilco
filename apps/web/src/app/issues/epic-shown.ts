import { Component, input } from '@angular/core';
import type { EpicRef } from '@wilco/contracts';
import { EpicTag } from '../ui/atoms/epic-tag';

/** The Showing line of the board and the issue list while they show one epic alone (epics design, "The web: the board and the issue list"): the words, then the epic's tag, cut when the line is narrow; the name said once, the tag being hidden from screen readers. */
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
    :host {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      min-inline-size: 0;
      max-inline-size: 100%;
      white-space: nowrap;
    }
  `,
})
export class EpicShown {
  readonly epic = input.required<EpicRef>();
}
