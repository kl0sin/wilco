import { Component, booleanAttribute, computed, input } from '@angular/core';
import type { Priority } from '@wilco/contracts';

/** Each level as an image's name, a whole sentence each. */
const LABELS: Readonly<Record<Priority, string>> = {
  highest: $localize`Highest priority`,
  high: $localize`High priority`,
  medium: $localize`Medium priority`,
  low: $localize`Low priority`,
  lowest: $localize`Lowest priority`,
};

/** The priority glyphs of issue-c-rail frame 03: chevrons in the type icons' 1.6 stroke, a diamond for Medium; Highest in --danger-text, High in --text, the rest in --text3. Only High and Highest show unless `always` (the Details rail, the select's options and the labels show all five, beside the name, so it is decorative there); `always` with `named` shows every level as an image named "Medium priority" and so on (the issue list's rows, where no name stands beside it). A part that draws it on a filled surface (the select's chosen option) sets the public `--priority-glyph-color`. */
@Component({
  selector: 'app-priority-glyph',
  templateUrl: './priority-glyph.html',
  styles: `
    :host {
      display: inline-flex;
    }
    svg {
      flex-shrink: 0;
      stroke: var(--priority-glyph-color, var(--priority-glyph-tone));
    }
    [data-tone='danger'] {
      --priority-glyph-tone: var(--danger-text);
    }
    [data-tone='strong'] {
      --priority-glyph-tone: var(--text);
    }
    [data-tone='quiet'] {
      --priority-glyph-tone: var(--text3);
    }
  `,
})
export class PriorityGlyph {
  readonly priority = input.required<Priority>();
  readonly always = input(false, { transform: booleanAttribute });
  readonly named = input(false, { transform: booleanAttribute });
  protected readonly decorative = computed(() => this.always() && !this.named());
  protected readonly shown = computed(
    () => this.always() || this.priority() === 'high' || this.priority() === 'highest',
  );
  protected readonly tone = computed(() => {
    const priority = this.priority();
    return priority === 'highest' ? 'danger' : priority === 'high' ? 'strong' : 'quiet';
  });
  protected readonly label = computed(() => (this.decorative() ? null : LABELS[this.priority()]));
}
