import { Component, input } from '@angular/core';

/** The wilco mark: an accent square with the beacon in it, from the mockups. Decorative: the wordmark text or the heading next to it names it. `tone="quiet"` draws it in `--text3` on a faint square, for a failure or a missing page, which should not light the orange (issue-c-states frames 02 to 08); `tone="ink"` draws it in `--text` with the beacon in `--card`, for wilco as the actor of its own changes in an activity (sprint frame 18), where orange would read as a call to act. */
@Component({
  selector: 'app-mark',
  host: {
    'aria-hidden': 'true',
    '[class.quiet]': "tone() === 'quiet'",
    '[class.ink]': "tone() === 'ink'",
  },
  template: `
    <svg
      [attr.width]="size()"
      [attr.height]="size()"
      viewBox="0 0 24 24"
      fill="none"
      stroke-width="2"
      stroke-linecap="round"
    >
      <rect width="24" height="24" rx="6"></rect>
      <circle cx="12" cy="12" r="2.3"></circle>
      <path
        d="M8.6 8.6a4.8 4.8 0 0 0 0 6.8M15.4 8.6a4.8 4.8 0 0 1 0 6.8M6 6a8.5 8.5 0 0 0 0 12M18 6a8.5 8.5 0 0 1 0 12"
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
    rect {
      fill: var(--accent);
    }
    circle {
      fill: var(--on-accent);
    }
    path {
      stroke: var(--on-accent);
    }
    :host(.quiet) rect {
      fill: color-mix(in srgb, var(--text3) 18%, transparent);
    }
    :host(.quiet) circle {
      fill: var(--text3);
    }
    :host(.quiet) path {
      stroke: var(--text3);
    }
    :host(.ink) rect {
      fill: var(--text);
    }
    :host(.ink) circle {
      fill: var(--card);
    }
    :host(.ink) path {
      stroke: var(--card);
    }
  `,
})
export class Mark {
  /** 16 (footer), 24 (top bar), 40 (empty state). */
  readonly size = input<16 | 22 | 24 | 40>(24);
  readonly tone = input<'accent' | 'quiet' | 'ink'>('accent');
}
