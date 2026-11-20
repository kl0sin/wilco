import { Component, computed, input } from '@angular/core';
import type { Priority } from '@wilco/contracts';

/** Not in the mockups: chevrons in the type icons' style. Only High and Highest show unless `always`. */
@Component({
  selector: 'app-priority-glyph',
  templateUrl: './priority-glyph.html',
  styles: `
    :host {
      display: inline-flex;
    }
  `,
})
export class PriorityGlyph {
  readonly priority = input.required<Priority>();
  readonly always = input(false);
  protected readonly shown = computed(
    () => this.always() || this.priority() === 'high' || this.priority() === 'highest',
  );
  protected readonly label = computed(() => {
    if (this.always()) return null;
    return this.priority() === 'highest' ? $localize`Highest priority` : $localize`High priority`;
  });
}
