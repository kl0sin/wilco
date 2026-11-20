import { Component, computed, input } from '@angular/core';
import type { Size } from '@wilco/contracts';

@Component({
  selector: 'app-size-chip',
  template: `<span role="img" class="mono" [attr.aria-label]="label()">{{ size() }}</span>`,
  styles: `
    span {
      --size-chip-size: 20px;
      --size-chip-pad: 5px; /* the mockup's 0 5 */
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: var(--size-chip-size);
      height: var(--size-chip-size);
      padding: 0 var(--size-chip-pad);
      box-sizing: border-box;
      border-radius: var(--radius-sm);
      box-shadow: var(--ring-hairline);
      font-weight: var(--fw-semibold);
      color: var(--text2);
    }
  `,
})
export class SizeChip {
  readonly size = input.required<Size>();
  protected readonly label = computed(() => $localize`Size ${this.size()}:size:`);
}
