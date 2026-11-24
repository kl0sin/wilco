import { Component } from '@angular/core';

/** A main column and an aside of `--aside-width` (the reading page's 380 px side panel) beside it; below `split` (900 px), or in a sheet too narrow for both (at 1024 px with the sidebar open), the aside follows the main column, as it already does in the DOM. */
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
    @container sheet (width < 960px) {
      :host {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class Split {}
