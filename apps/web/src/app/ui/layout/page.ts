import { Component, input } from '@angular/core';

/** The two page widths of the shell (design 2026-11-23, the owner's corrections): `workspace` is fluid with the sheet's sides and no maximum (Projects, Issues, Backlog, Board, People, Members); `reading` centres its content at most `--reading-max` wide (Issue, Connect, New project, Status). `settings` is the two in turn (settings-width option 3, the owner's choice of 2026-12-14): `reading` on a sheet under 844 px, `workspace` from it, a 1100 px window beside the open sidebar (a project's Settings and the organisation's). */
export type PageWidth = 'workspace' | 'reading' | 'settings';

/** The page container inside the sheet: its width, the sheet's sides and its padding, and the size of the page title (38/40 on a workspace page, 44/46 on a reading page), which the page header and the page state read. Not a landmark: `<main>` is the app's. */
@Component({
  selector: 'app-page',
  host: { '[attr.data-width]': 'width()' },
  template: `<ng-content />`,
  styles: `
    :host {
      --page-title-size: var(--fs-display-workspace);
      --page-title-line: var(--lh-display-workspace);
      display: block;
      box-sizing: border-box;
      inline-size: 100%;
      padding: var(--space-16) var(--sheet-pad) var(--page-pad-bottom);
      position: relative;
      z-index: var(--z-content);
    }
    :host([data-width='reading']),
    :host([data-width='settings']) {
      --page-title-size: var(--fs-display-reading);
      --page-title-line: var(--lh-display-reading);
      max-inline-size: calc(var(--reading-max) + 2 * var(--sheet-pad));
      margin-inline: auto;
      padding-block-end: var(--page-pad-bottom-form);
    }
    @media (width < 640px) {
      :host {
        padding-inline: var(--gutter-narrow);
      }
      /* One title size for every reading page on a phone: the section size, as the issue title takes there (settings-general frame 22). */
      :host([data-width='reading']),
      :host([data-width='settings']) {
        --page-title-size: var(--fs-display-section);
        --page-title-line: var(--lh-display-section);
      }
    }
    /* Settings take the whole sheet from 844 px of it: workspace's width, title and bottom padding. */
    @container sheet (width >= 844px) {
      :host([data-width='settings']) {
        --page-title-size: var(--fs-display-workspace);
        --page-title-line: var(--lh-display-workspace);
        max-inline-size: none;
        padding-block-end: var(--page-pad-bottom);
      }
    }
  `,
})
export class Page {
  readonly width = input<PageWidth>('workspace');
}
