import { Component, input } from '@angular/core';

/** A field's name in an idea's Details skeleton, unseen, in the rail's term column and type (`details-rail.ts`: its 112 with fields less the 8 before the words; `scripts/tokens.test.mjs` holds the two together), padded as the rail pads an idea's term: the row grows by its lines as the drawn one does. It takes no room in the row: the value starts where the others' do. Its own part only to keep the skeleton's style under its budget; drawn by `app-issue-skeleton` alone. */
@Component({
  selector: 'app-skeleton-term',
  template: `{{ term() }}`,
  styles: `
    :host {
      --term-w: 104px;
      visibility: hidden;
      inline-size: var(--term-w);
      margin-inline-end: calc(-1 * var(--term-w) - var(--space-32));
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      padding-block: calc((var(--issue-skeleton-row) - var(--lh-small)) / 2);
    }
  `,
})
export class SkeletonTerm {
  readonly term = input.required<string>();
}
