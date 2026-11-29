import { Component } from '@angular/core';
import { PreviewHead } from '../issues/preview-head';

/** The issue preview's head (issue preview design, "The pane"): the pane's head with the walk hint, Open and its ↵ cap, and Close; the missing state's head, with Close alone. Each in a 420 px strip of the pane's surface. Invented data only. */
@Component({
  selector: 'app-preview-parts',
  imports: [PreviewHead],
  template: `
    <h3 i18n>Preview: the head of the pane</h3>
    <div class="strip" [attr.data-head]="'pane'">
      <app-preview-head [key]="'DSP-221'" [walk]="true" />
    </div>
    <h3 i18n>Preview: the head of an issue not found</h3>
    <div class="strip" [attr.data-head]="'missing'">
      <app-preview-head [key]="'DSP-999'" [open]="false" />
    </div>
  `,
  styles: `
    .strip {
      inline-size: min(100%, calc(var(--side-panel) + var(--space-40)));
      margin-block-end: var(--space-24);
      background: var(--canvas);
    }
  `,
})
export class PreviewParts {}
