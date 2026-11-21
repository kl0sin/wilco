import { Component, booleanAttribute, computed, input } from '@angular/core';
import type { Size } from '@wilco/contracts';
import { SizeChip } from './size-chip';

/** Each size in words, as its option and the trigger's name say it ("Size: Large", issue-c-rail frame 06). */
export const SIZE_NAMES: Readonly<Record<Size, string>> = {
  XS: $localize`Extra small`,
  S: $localize`Small`,
  M: $localize`Medium`,
  L: $localize`Large`,
  XL: $localize`Extra large`,
};
/** What no size is called. */
export const SIZE_NONE = $localize`None`;

/** A size as a value (issue-c-rail frames 01 and 06): its chip and its name, the chips in one column so the names line up; no size is its name alone ("None") in the quiet colour. `chipOnly` draws a size as its chip alone, as the rail's value does. */
@Component({
  selector: 'app-size-label',
  imports: [SizeChip],
  template: `
    @if (size(); as value) {
      <span class="chip" [class.slot]="!chipOnly()"><app-size-chip [size]="value" /></span>
    }
    @if (!size() || !chipOnly()) {
      <span class="name" [class.none]="!size()">{{ shown() }}</span>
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
  /** The size in words; by default its own ("Large", and "None" for no size). */
  readonly name = input<string>();
  readonly chipOnly = input(false, { transform: booleanAttribute });
  protected readonly shown = computed(() => {
    const size = this.size();
    return this.name() ?? (size ? SIZE_NAMES[size] : SIZE_NONE);
  });
}
