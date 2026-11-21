import { Component, input } from '@angular/core';

/** `wide` for lists (project list, people, tokens), `form` for forms (new project, settings), `full` for the board and the issue pages: gutters only. */
export type PageWidth = 'wide' | 'form' | 'full';

/** The page container: its width, gutters and padding (docs/design/design-system.md 5.4). Not a landmark: `<main>` is the app's. */
@Component({
  selector: 'app-page',
  host: { '[attr.data-width]': 'width()' },
  template: `<ng-content />`,
  styles: `
    :host {
      display: block;
      box-sizing: border-box;
      inline-size: 100%;
      max-inline-size: var(--page-wide);
      margin-inline: auto;
      padding: var(--page-pad-top) var(--gutter) var(--page-pad-bottom);
      position: relative;
      z-index: var(--z-content);
    }
    :host([data-width='form']) {
      max-inline-size: var(--page-form);
      padding-block-end: var(--page-pad-bottom-form);
    }
    :host([data-width='full']) {
      max-inline-size: none;
    }
    @media (width < 640px) {
      :host {
        padding-inline: var(--gutter-narrow);
      }
    }
  `,
})
export class Page {
  readonly width = input<PageWidth>('wide');
}
