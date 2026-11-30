import { Component, booleanAttribute, computed, input } from '@angular/core';

/** The changed mark (board-c frames 01 and states 16; design system 5.1 "beacon glyph"): a dot with two waves each side in `--accent` (spec 11: orange for "new since your last visit"), an image named "Changed since your last visit", so it never means by colour alone; its shape differs from every status glyph. `size="card"` is 16 × 11 at a card's corner, `size="line"` 14 × 9 in a sentence. `decorative` where words beside it say what it means (the since-line it leads as its legend, the changed filter's toggle); `tone="quiet"` draws it in `--text2`, for a control (the toggle: orange is for the legend and the cards). */
@Component({
  selector: 'app-changed-mark',
  host: {
    '[attr.aria-hidden]': "decorative() ? 'true' : null",
    '[class.quiet]': "tone() === 'quiet'",
  },
  template: `
    <svg
      [attr.role]="decorative() ? null : 'img'"
      [attr.aria-label]="decorative() ? null : label()"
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
    :host(.quiet) circle {
      fill: var(--text2);
    }
    :host(.quiet) path {
      stroke: var(--text2);
    }
  `,
})
export class ChangedMark {
  readonly size = input<'card' | 'line'>('card');
  readonly decorative = input(false, { transform: booleanAttribute });
  readonly tone = input<'accent' | 'quiet'>('accent');
  /** The image's name: the board's by default; the sidebar's For you row names it "Something new for you". */
  readonly label = input($localize`Changed since your last visit`);
  protected readonly box = computed(() =>
    this.size() === 'card' ? { width: 16, height: 11 } : { width: 14, height: 9 },
  );
}
