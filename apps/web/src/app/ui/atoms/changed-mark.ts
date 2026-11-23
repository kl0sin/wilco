import { Component, computed, input } from '@angular/core';

/** The changed mark (board-c frames 01 and states 16; design system 5.1 "beacon glyph"): a dot with two waves each side in `--accent` (spec 11: orange for "new since your last visit"), an image named "Changed since your last visit", so it never means by colour alone; its shape differs from every status glyph. `size="card"` is 16 × 11 at a card's corner, `size="line"` 14 × 9 in a sentence. */
@Component({
  selector: 'app-changed-mark',
  template: `
    <svg
      role="img"
      aria-label="Changed since your last visit"
      i18n-aria-label
      [attr.width]="box().width"
      [attr.height]="box().height"
      viewBox="0 0 20 14"
      fill="none"
      stroke-width="1.7"
      stroke-linecap="round"
    >
      <circle cx="10" cy="7" r="2.3"></circle>
      <path
        d="M6.6 3.6a4.8 4.8 0 0 0 0 6.8M13.4 3.6a4.8 4.8 0 0 1 0 6.8M3.6 1.2a8.2 8.2 0 0 0 0 11.6M16.4 1.2a8.2 8.2 0 0 1 0 11.6"
      ></path>
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex-shrink: 0;
    }
    svg {
      display: block;
    }
    circle {
      fill: var(--accent);
    }
    path {
      stroke: var(--accent);
    }
  `,
})
export class ChangedMark {
  readonly size = input<'card' | 'line'>('card');
  protected readonly box = computed(() =>
    this.size() === 'card' ? { width: 16, height: 11 } : { width: 14, height: 9 },
  );
}
