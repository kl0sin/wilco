import { Component, input } from '@angular/core';

/** The dials of a health, 14 px (ideas design, "The web: the list"): `on` a ring with a dot in `--st-done`, `risk` a ring half filled in `--st-progress`, `off` a disc crossed by a bar in `--danger-text`. Hidden from screen readers: the words beside it say what it means. An idea's health (`app-health`) and Organisation › GitHub's failed deliveries draw it. */
@Component({
  selector: 'app-dial',
  template: `
    @switch (look()) {
      @case ('on') {
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" [attr.data-dial]="'on'">
          <circle class="ring" cx="7" cy="7" r="5.4" stroke-width="1.5"></circle>
          <circle class="fill" cx="7" cy="7" r="2.6"></circle>
        </svg>
      }
      @case ('risk') {
        <svg
          width="14"
          height="14"
          viewBox="0 0 14 14"
          aria-hidden="true"
          [attr.data-dial]="'risk'"
        >
          <circle class="ring" cx="7" cy="7" r="5.4" stroke-width="1.5"></circle>
          <path class="fill" d="M3.4 7a3.6 3.6 0 0 0 7.2 0Z"></path>
        </svg>
      }
      @case ('off') {
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" [attr.data-dial]="'off'">
          <circle class="fill" cx="7" cy="7" r="6.2"></circle>
          <path class="mark" d="M4.2 7h5.6" stroke-width="1.8" stroke-linecap="round"></path>
        </svg>
      }
    }
  `,
  styles: `
    /* The svg's own 14 px box, in a row of the words it goes with. */
    :host {
      display: inline-flex;
      flex-shrink: 0;
    }
    .ring {
      fill: none;
    }
    [data-dial='on'] .ring {
      stroke: var(--st-done);
    }
    [data-dial='on'] .fill {
      fill: var(--st-done);
    }
    [data-dial='risk'] .ring {
      stroke: var(--st-progress);
    }
    [data-dial='risk'] .fill {
      fill: var(--st-progress);
    }
    [data-dial='off'] .fill {
      fill: var(--danger-text);
    }
    .mark {
      stroke: var(--card);
    }
  `,
})
export class Dial {
  readonly look = input.required<'on' | 'risk' | 'off'>();
}
