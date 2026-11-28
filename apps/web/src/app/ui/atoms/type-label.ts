import { Component, input } from '@angular/core';
import type { EpicColor } from '@wilco/contracts';
import { TypeIcon } from './type-icon';

/** A type as a value: its icon and its name. The icon is hidden from assistive technology, so the type is said once, by the text. */
@Component({
  selector: 'app-type-label',
  imports: [TypeIcon],
  template: `<app-type-icon
      [icon]="type().icon"
      [name]="type().name"
      [color]="color()"
      aria-hidden="true"
    /><span class="name">{{ type().name }}</span>`,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: var(--space-8);
      min-inline-size: 0;
    }
    /* Public --value-label-white-space: normal lets the name wrap where there is room for lines (the select's options). */
    .name {
      min-inline-size: 0;
      overflow: hidden;
      white-space: var(--value-label-white-space, nowrap);
      text-overflow: ellipsis;
      overflow-wrap: anywhere;
    }
  `,
})
export class TypeLabel {
  readonly type = input.required<{ name: string; icon: string }>();
  /** Where the label stands for one issue: its `epicColor` (`TypeIcon`'s `color`). */
  readonly color = input<EpicColor | null | undefined>(undefined);
}
