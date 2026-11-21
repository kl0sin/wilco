import { Component, computed, input } from '@angular/core';
import type { Priority } from '@wilco/contracts';

/** The priority glyphs of issue-c-rail frame 03: chevrons in the type icons' 1.6 stroke, a diamond for Medium; Highest in --danger-text, High in --text, the rest in --text3. Only High and Highest show unless `always` (the Details rail, the select's options and the labels show all five). A part that draws it on a filled surface (the select's chosen option) sets the public `--priority-glyph-color`. */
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
  readonly always = input(false);
  protected readonly shown = computed(
    () => this.always() || this.priority() === 'high' || this.priority() === 'highest',
  );
  protected readonly tone = computed(() => {
    const priority = this.priority();
    return priority === 'highest' ? 'danger' : priority === 'high' ? 'strong' : 'quiet';
  });
  protected readonly label = computed(() => {
    if (this.always()) return null;
    return this.priority() === 'highest' ? $localize`Highest priority` : $localize`High priority`;
  });
}
