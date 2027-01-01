import { Component, input } from '@angular/core';
import type { EpicRef } from '@wilco/contracts';
import { ParentProperty } from './parent-property';

/** The Parent row's value in an issue's Details skeleton, its epic known from a row: the value laid out unseen as the rail draws it (`app-parent-property`), a long epic's name on its lines, under the row's bar, so the card is as tall as the drawn one. It keeps the room of the select's chevron. Its own part only to keep the skeleton's style under its budget; drawn by `app-issue-skeleton` alone. */
@Component({
  selector: 'app-skeleton-parent',
  imports: [ParentProperty],
  template: `<span class="wl-skeleton"></span
    ><app-parent-property [parent]="epic()" [epics]="null" project="" />`,
  styles: `
    :host {
      --prop-row: var(--issue-skeleton-row);
      flex: 1;
      display: grid;
      align-items: center;
      min-inline-size: 0;
      margin-inline: calc(-1 * var(--space-8)) var(--space-10);
    }
    .wl-skeleton,
    app-parent-property {
      grid-area: 1 / 1;
    }
    .wl-skeleton {
      inline-size: 34%;
      block-size: var(--space-12);
      margin-inline-start: var(--space-8);
    }
    app-parent-property {
      visibility: hidden;
    }
  `,
})
export class SkeletonParent {
  readonly epic = input.required<EpicRef>();
}
