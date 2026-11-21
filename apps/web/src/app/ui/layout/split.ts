import { Component } from '@angular/core';

/** A main column and an aside of `--aside-width` beside it; below `split` (900 px) the aside follows the main column, as it already does in the DOM. */
@Component({
  selector: 'app-split',
  template: `<ng-content select="[main]" /><ng-content select="[aside]" />`,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr) var(--aside-width);
      gap: var(--space-32);
      align-items: start;
    }
    @media (width < 900px) {
      :host {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class Split {}
