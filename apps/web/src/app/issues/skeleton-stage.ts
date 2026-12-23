import { Component, input } from '@angular/core';

/** An idea's key line in its skeleton when the Ideas list's row named the stage (minors round 2): the stage's pill with its name unseen in the pill's type (status-control.ts: 13/20 at 600, the glyph's 14 and the chevron's 10 each 8 from the name, 12 in from each side), the kicker's bar standing for the presence room's 64, and the "⋯" room's 32, so the pill wraps where the drawn one does (a long stage on a phone) and the line keeps its height. */
@Component({
  selector: 'app-skeleton-stage',
  template: `
    <span class="wl-skeleton pill"
      ><span>{{ name() }}</span></span
    ><span class="wl-skeleton kicker"></span><span class="more"></span>
  `,
  styles: `
    :host {
      display: contents;
    }
    .pill {
      flex: 0 1 auto;
      min-inline-size: 0;
      box-sizing: border-box;
      min-block-size: var(--control-md);
      margin-block: calc(-1 * var(--space-6));
      padding: var(--space-6) calc(var(--space-12) + var(--space-8) + var(--space-10))
        var(--space-6) calc(var(--space-12) + var(--space-8) + var(--space-14));
      border-radius: var(--radius-pill);
      font-size: var(--fs-small);
      line-height: var(--lh-body);
      font-weight: var(--fw-semibold);
    }
    /* Unseen as app-skeleton-words' words are: out of sight for every reader and every colour scheme. */
    .pill > span {
      visibility: hidden;
    }
    .kicker {
      flex: none;
      inline-size: var(--idea-skeleton-kicker);
      block-size: var(--space-10);
    }
    .more {
      flex: none;
      inline-size: var(--control-md);
    }
  `,
})
export class SkeletonStage {
  readonly name = input.required<string>();
}
