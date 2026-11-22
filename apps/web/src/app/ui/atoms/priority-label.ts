import { Component, computed, input } from '@angular/core';
import type { Priority } from '@wilco/contracts';
import { PriorityGlyph } from './priority-glyph';

/** The priorities by name, for the labels, the select's options, the activity and the Details rail. */
export const PRIORITY_NAMES: Readonly<Record<string, string>> = {
  highest: $localize`Highest`,
  high: $localize`High`,
  medium: $localize`Medium`,
  low: $localize`Low`,
  lowest: $localize`Lowest`,
};

/** A priority as a value: its glyph (all five levels) and its name. A value it does not know (an old one the activity still carries) is shown as it is, without a glyph. */
@Component({
  selector: 'app-priority-label',
  imports: [PriorityGlyph],
  template: `
    @if (known(); as value) {
      <app-priority-glyph [priority]="value" [always]="true" />
    }
    <span>{{ name() }}</span>
  `,
  styles: `
    /* Public --value-label-display: inline lets the label run in a sentence, so the words after it keep to its name instead of breaking after a box (the activity). */
    :host {
      display: var(--value-label-display, inline-flex);
      align-items: center;
      white-space: nowrap;
    }
    /* Public --value-label-gap: the room between the glyph or face and the name (the activity's sentences draw it tighter). */
    app-priority-glyph {
      margin-inline-end: var(--value-label-gap, var(--space-8));
      vertical-align: middle;
    }
  `,
})
export class PriorityLabel {
  /** A `Priority`; any other text is shown as it is. */
  readonly priority = input.required<string>();
  protected readonly known = computed(() =>
    Object.hasOwn(PRIORITY_NAMES, this.priority()) ? (this.priority() as Priority) : null,
  );
  protected readonly name = computed(() => {
    const known = this.known();
    return known ? (PRIORITY_NAMES[known] ?? known) : this.priority();
  });
}
