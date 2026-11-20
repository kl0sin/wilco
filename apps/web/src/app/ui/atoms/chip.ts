import { Component, input } from '@angular/core';

export type ChipTone = 'neutral' | 'warn' | 'count';

/** A small pill of plain text (the whole sentence, never a bare number): `neutral` for a label, `warn` for "Development only", `count` for the viewer's own capped count ("3 assigned to you", "99+ assigned to you"), never a total that grows with data. */
@Component({
  selector: 'app-chip',
  host: { '[attr.data-tone]': 'tone()' },
  template: `<ng-content />`,
  styles: `
    :host {
      --chip-height: 22px;
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      min-block-size: var(--chip-height);
      padding: 0 var(--space-8);
      border-radius: var(--radius-pill);
      box-shadow: var(--ring-chip);
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      font-weight: var(--fw-semibold);
      color: var(--text2);
      white-space: nowrap;
    }
    :host([data-tone='warn']) {
      color: var(--chip-warn);
    }
    :host([data-tone='count']) {
      color: var(--text);
      box-shadow: var(--ring-ink);
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class Chip {
  readonly tone = input<ChipTone>('neutral');
}
