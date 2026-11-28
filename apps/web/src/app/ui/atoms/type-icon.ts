import { Component, computed, input } from '@angular/core';
import type { EpicColor } from '@wilco/contracts';

/** The type icons of backlog-light.html and issue-light.html, each in its type's colour. An issue's row or card passes `color` (the issue's `epicColor`): an epic's glyph is then drawn in its own colour's ink, the default colour's when it has none, on the same 14 px box as every other type; a type on its own (settings, the filters, a select) passes nothing and keeps the type's tone. A part that draws it on a filled surface (the select's chosen option) sets the public `--type-icon-color`. */
@Component({
  selector: 'app-type-icon',
  templateUrl: './type-icon.html',
  styles: `
    :host {
      display: inline-flex;
    }
    svg {
      flex-shrink: 0;
      stroke: var(--type-icon-color, var(--type-icon-tone));
    }
    [data-icon='task'] {
      --type-icon-tone: var(--type-task);
    }
    [data-icon='bug'] {
      --type-icon-tone: var(--type-bug);
    }
    [data-icon='epic'] {
      --type-icon-tone: var(--type-epic);
    }
    [data-icon='idea'] {
      --type-icon-tone: var(--text2);
    }
  `,
})
export class TypeIcon {
  readonly icon = input.required<string>();
  readonly name = input.required<string>();
  /** Bound only where the icon stands for one issue: null (a standard issue, or an epic whose colour is not known) reads as the default colour, the first of `EPIC_COLORS`, written here so the eager shell does not import the contracts' index; undefined, bound or not, is a type on its own. */
  readonly color = input(undefined, {
    transform: (color: EpicColor | null | undefined) =>
      color === undefined ? color : (color ?? 'indigo'),
  });
  /** An epic of one issue: its colour's ink, as its tag's glyph (`app-epic-tag`). */
  protected readonly tone = computed(() => {
    const color = this.color();
    return color && this.drawn() === 'epic' ? `var(--epic-${color}-ink)` : null;
  });
  protected readonly drawn = computed(() =>
    ['task', 'bug', 'epic', 'idea'].includes(this.icon()) ? this.icon() : 'task',
  );
}
