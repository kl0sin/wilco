import { Component, input } from '@angular/core';

export type ChipTone = 'neutral' | 'warn' | 'count' | 'role';

/** A small pill of plain text (the whole sentence, never a bare number): `neutral` for a label ("You"), `role` for a person's role ("Owner"), `warn` for "Development only", `count` for the viewer's own capped count ("3 assigned to you", "99+ assigned to you"), never a total that grows with data. */
@Component({
  selector: 'app-chip',
  host: { '[attr.data-tone]': 'tone()' },
  template: `<ng-content />`,
  styles: `
    :host {
      --chip-height: 22px;
      --chip-warn-ring: inset 0 0 0 1px var(--chip-warn);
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
    /* Ringed in its own colour, as the signin mockup draws it. */
    :host([data-tone='warn']) {
      color: var(--chip-warn);
      box-shadow: var(--chip-warn-ring);
    }
    /* A person's role (people mockup): the plain chip with its word in --text. */
    :host([data-tone='role']) {
      color: var(--text);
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
