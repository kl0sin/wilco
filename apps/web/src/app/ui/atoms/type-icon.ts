import { Component, computed, input } from '@angular/core';

/** The type icons of backlog-light.html and issue-light.html, each in its type's colour. A part that draws it on a filled surface (the select's chosen option) sets the public `--type-icon-color`. */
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
  protected readonly drawn = computed(() =>
    ['task', 'bug', 'epic', 'idea'].includes(this.icon()) ? this.icon() : 'task',
  );
}
