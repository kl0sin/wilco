import { Component, computed, input } from '@angular/core';
import type { Size } from '@wilco/contracts';

@Component({
  selector: 'app-size-chip',
  template: `<span role="img" class="mono" [attr.aria-label]="label()">{{ size() }}</span>`,
  styles: `
    span {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 20px;
      height: 20px;
      padding: 0 4px;
      box-sizing: border-box;
      border-radius: 6px;
      box-shadow: inset 0 0 0 1px var(--hairline2);
      font-weight: 600;
      color: var(--text2);
    }
  `,
})
export class SizeChip {
  readonly size = input.required<Size>();
  protected readonly label = computed(() => $localize`Size ${this.size()}:size:`);
}
