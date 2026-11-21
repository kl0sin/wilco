import { Component, booleanAttribute, input } from '@angular/core';
import type { Size } from '@wilco/contracts';
import { SizeChip } from './size-chip';

/** A size as a value (issue-c-rail frames 01 and 06): its chip and its name, the chips in one column so the names line up; no size is its name alone ("None") in the quiet colour. `chipOnly` draws a size as its chip alone, as the rail's value does. */
@Component({
  selector: 'app-size-label',
  imports: [SizeChip],
  template: `
    @if (size(); as value) {
      <span class="chip" [class.slot]="!chipOnly()"><app-size-chip [size]="value" /></span>
    }
    @if (!size() || !chipOnly()) {
      <span class="name" [class.none]="!size()">{{ name() }}</span>
    }
  `,
  styles: `
    :host {
      --size-label-slot: 26px; /* the widest chip, XS or XL */
      display: inline-flex;
      align-items: center;
      gap: var(--space-8);
      min-inline-size: 0;
      max-inline-size: 100%;
    }
    .chip {
      display: inline-flex;
      flex-shrink: 0;
    }
    .slot {
      min-inline-size: var(--size-label-slot);
    }
    /* Public --value-label-white-space: normal lets the name wrap where there is room for lines (the select's options). */
    .name {
      min-inline-size: 0;
      overflow: hidden;
      white-space: var(--value-label-white-space, nowrap);
      text-overflow: ellipsis;
      overflow-wrap: anywhere;
    }
    /* Public --value-label-quiet: the colour of "None", for a part that draws it on a filled surface (the select's chosen option). */
    .none {
      color: var(--value-label-quiet, var(--text3));
    }
  `,
})
export class SizeLabel {
  readonly size = input.required<Size | null>();
  /** The size in words ("Large"), or what no size is called ("None"). */
  readonly name = input.required<string>();
  readonly chipOnly = input(false, { transform: booleanAttribute });
}
