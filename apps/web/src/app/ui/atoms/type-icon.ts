import { Component, computed, input } from '@angular/core';

/** The type icons of backlog-light.html and issue-light.html. */
@Component({
  selector: 'app-type-icon',
  templateUrl: './type-icon.html',
  styles: `
    :host {
      display: inline-flex;
    }
  `,
})
export class TypeIcon {
  readonly icon = input.required<string>();
  readonly name = input.required<string>();
  protected readonly drawn = computed(() =>
    ['task', 'bug', 'epic'].includes(this.icon()) ? this.icon() : 'task',
  );
}
