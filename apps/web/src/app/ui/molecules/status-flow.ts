import { Component, input } from '@angular/core';
import { StatusGlyph } from '../atoms/status-glyph';

/** A workflow at a glance (new-project mockup): its statuses in order, each a small chip of glyph and name, never colour alone. Spans with list roles, so it may sit inside a label (a template tile); the list has no name of its own, because inside a tile it is part of the radio's description, where an `aria-label` would replace the status names. `color` is the status's palette token name, as the API gives it. */
@Component({
  selector: 'app-status-flow',
  imports: [StatusGlyph],
  template: `
    <span class="flow" role="list">
      @for (status of statuses(); track status.name) {
        <span class="status" role="listitem"
          ><app-status-glyph [color]="status.color" />{{ status.name }}</span
        >&ngsp;
      }
    </span>
  `,
  styles: `
    :host {
      --flow-chip-height: 22px;
      --flow-glyph-gap: 5px;
      display: block;
    }
    .flow {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-6) var(--space-4);
    }
    .status {
      display: inline-flex;
      align-items: center;
      gap: var(--flow-glyph-gap);
      block-size: var(--flow-chip-height);
      padding-block: 0;
      padding-inline: var(--space-6) var(--space-8);
      border-radius: var(--radius-pill);
      box-shadow: var(--ring-hairline);
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      color: var(--text2);
      white-space: nowrap;
    }
  `,
})
export class StatusFlow {
  readonly statuses = input.required<readonly { name: string; color: string }[]>();
}
