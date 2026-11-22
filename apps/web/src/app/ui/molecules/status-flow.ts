import { Component, input } from '@angular/core';
import { Icon } from '../atoms/icon';
import { StatusGlyph } from '../atoms/status-glyph';

/** A workflow at a glance (new-project mockup): its statuses in order, each a small chip of glyph and name, never colour alone. Spans with list roles, so it may sit inside a label (a template tile); the list has no name of its own, because inside a tile it is part of the radio's description, where an `aria-label` would replace the status names. `color` is the status's palette token name, as the API gives it. */
@Component({
  selector: 'app-status-flow',
  imports: [Icon, StatusGlyph],
  template: `
    <span class="flow" role="list">
      @for (status of statuses(); track status.name; let last = $last) {
        <span class="status" role="listitem"
          ><app-status-glyph [color]="status.color" /><span class="name">{{
            status.name
          }}</span></span
        >&ngsp;
        @if (arrows() && !last) {
          <app-icon class="arrow" name="arrow-right" [size]="12" />
        }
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
    .arrow {
      color: var(--text2);
    }
    /* The arrow points the way the flow reads. */
    .arrow:dir(rtl) {
      scale: -1 1;
    }
    /* One line at 22 px for a short name; a long one wraps inside its chip, never past the container (a status name may be 50 characters, one word). */
    .status {
      display: inline-flex;
      align-items: center;
      gap: var(--flow-glyph-gap);
      min-block-size: var(--flow-chip-height);
      max-inline-size: 100%;
      min-inline-size: 0;
      padding-block: 0;
      padding-inline: var(--space-6) var(--space-8);
      border-radius: var(--radius-pill);
      box-shadow: var(--ring-hairline);
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      color: var(--text2);
      overflow-wrap: anywhere;
    }
    .status app-status-glyph {
      flex: none;
    }
    .name {
      min-inline-size: 0;
    }
  `,
})
export class StatusFlow {
  readonly statuses = input.required<readonly { name: string; color: string }[]>();
  /** An arrow between two statuses: the order a workflow's summary reads in (settings-workflow frame 01). */
  readonly arrows = input(false);
}
